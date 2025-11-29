import React, { useState, useRef } from 'react';
import { UploadCloud, VideoIcon, AlertCircle, BrainCircuit, Layers, Lightning, Globe, Settings, Sparkles } from './components/Icons';
import { AnalysisState, FileData, VideoAnalysis, AnalysisConfig, Language } from './types';
import { analyzeVideoContent } from './services/geminiService';
import AnalysisView from './components/AnalysisView';
import { translations } from './translations';

const MAX_FILE_SIZE_MB = 2048; // 2GB Capacity

const App: React.FC = () => {
  const [analysisState, setAnalysisState] = useState<AnalysisState>(AnalysisState.IDLE);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [fileData, setFileData] = useState<FileData | null>(null);
  const [analysisResult, setAnalysisResult] = useState<VideoAnalysis | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  
  // Configuration State
  const [config, setConfig] = useState<AnalysisConfig>({
      enableDeepThinking: false,
      enableWebSearch: false,
      targetPlatform: 'TikTok',
      language: 'fr'
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = translations[config.language];

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      const file = event.target.files[0];
      
      // Validation
      if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
        setErrorMsg(`${t.fileTooLarge} ${MAX_FILE_SIZE_MB}MB (2GB).`);
        return;
      }

      setErrorMsg(null);
      setAnalysisResult(null);
      
      try {
        const preview = URL.createObjectURL(file);
        
        setFileData({
          file,
          previewUrl: preview,
          mimeType: file.type
        });
        
        // Move to STAGED state to allow configuration
        setAnalysisState(AnalysisState.STAGED); 
      } catch (err) {
        setErrorMsg(t.failedProcess);
        setAnalysisState(AnalysisState.ERROR);
      }
    }
  };

  const startAnalysis = async () => {
    if (!fileData) return;

    setAnalysisState(AnalysisState.UPLOADING);
    setStatusMessage(t.initializing);
    setErrorMsg(null);

    try {
      const result = await analyzeVideoContent(
        fileData.file, 
        fileData.mimeType,
        config,
        (status) => {
            // Mapping raw status to translated simplified status if possible, 
            // but for dynamic status updates we often keep them in English or simple mappings.
            // For now, we will use simplified translated status messages based on keywords.
            if (status.includes("Thinking")) setStatusMessage(t.deepThinking);
            else if (status.includes("Scanning")) setStatusMessage(t.scanningWeb);
            else if (status.includes("Processing") || status.includes("Analyzing")) setStatusMessage(t.geminiAnalysing);
            else setStatusMessage(status); // Fallback

            if (status.includes("Processing")) setAnalysisState(AnalysisState.PROCESSING);
            if (status.includes("Thinking") || status.includes("Scanning") || status.includes("Analyzing")) setAnalysisState(AnalysisState.ANALYZING);
        }
      );
      setAnalysisResult(result);
      setAnalysisState(AnalysisState.COMPLETE);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Gemini was unable to analyze this media. Please ensure your API key is valid.");
      setAnalysisState(AnalysisState.ERROR);
    }
  };

  const reset = () => {
    if (fileData?.previewUrl) {
        URL.revokeObjectURL(fileData.previewUrl);
    }
    setFileData(null);
    setAnalysisResult(null);
    setAnalysisState(AnalysisState.IDLE);
    setErrorMsg(null);
    setStatusMessage("");
    // Keep config settings for better UX
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const toggleConfig = (key: keyof AnalysisConfig) => {
      if (typeof config[key] === 'boolean') {
          setConfig(prev => ({ ...prev, [key]: !prev[key] }));
      }
  };

  const setPlatform = (platform: AnalysisConfig['targetPlatform']) => {
      setConfig(prev => ({ ...prev, targetPlatform: platform }));
  }
  
  const setLanguage = (lang: Language) => {
      setConfig(prev => ({ ...prev, language: lang }));
  }

  const isMediaImage = fileData?.mimeType.startsWith('image');
  const isMediaVideo = fileData?.mimeType.startsWith('video');

  return (
    <div className="min-h-screen bg-[#050505] text-slate-100 font-sans selection:bg-indigo-500/30" dir={config.language === 'ar' ? 'rtl' : 'ltr'}>
      
      {/* Background Ambience */}
      <div className="fixed inset-0 z-0 pointer-events-none">
          <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-900/10 rounded-full blur-[120px]"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-900/10 rounded-full blur-[120px]"></div>
      </div>

      <div className="relative z-10 max-w-7xl mx-auto p-6 md:p-12">
        
        {/* Header */}
        <header className="flex justify-between items-center mb-16">
          <div className="flex items-center gap-4 cursor-pointer" onClick={reset}>
            <div className="bg-gradient-to-br from-indigo-600 to-violet-600 p-3 rounded-2xl shadow-2xl shadow-indigo-900/50">
              <VideoIcon className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white via-indigo-100 to-slate-400 tracking-tight">
                ViralShorts AI
              </h1>
              <div className="flex items-center gap-2 mt-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span>
                  <p className="text-xs text-slate-500 font-medium tracking-widest uppercase">
                    {t.systemOperational}
                  </p>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
               {/* Language Selector */}
               <div className="relative group z-50">
                   <button className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-300 hover:border-indigo-500 transition-colors">
                       <span className="uppercase font-bold">{config.language}</span>
                       <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                   </button>
                   {/* Dropdown Container with Padding Bridge - Replaced mt-2 with pt-2 wrapper to fix hover gap */}
                   <div className="absolute right-0 top-full pt-2 w-32 hidden group-hover:block animate-fade-in">
                       <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-xl overflow-hidden">
                           {[
                               { code: 'en', label: 'English' },
                               { code: 'fr', label: 'Français' },
                               { code: 'es', label: 'Español' },
                               { code: 'pt', label: 'Português' },
                               { code: 'ar', label: 'العربية' }
                           ].map((lang) => (
                               <button 
                                   key={lang.code}
                                   onClick={() => setLanguage(lang.code as Language)}
                                   className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-800 transition-colors ${config.language === lang.code ? 'text-indigo-400 font-bold' : 'text-slate-300'}`}
                               >
                                   {lang.label}
                               </button>
                           ))}
                       </div>
                   </div>
               </div>

              {/* Status Indicator */}
              {analysisState !== AnalysisState.IDLE && (
                   <div className="hidden md:flex items-center gap-3 px-4 py-2 rounded-full bg-slate-900/50 border border-slate-800 backdrop-blur-sm">
                       <div className={`w-2 h-2 rounded-full ${
                           analysisState === AnalysisState.COMPLETE ? 'bg-green-400' : 'bg-amber-400 animate-pulse'
                       }`}></div>
                       <span className="text-xs font-mono text-slate-400 uppercase">
                           {analysisState.replace('_', ' ')}
                       </span>
                   </div>
              )}
          </div>
        </header>

        <main className="min-h-[60vh] flex flex-col items-center justify-center">
            
            {/* 1. IDLE STATE - Upload Area */}
            {analysisState === AnalysisState.IDLE && (
                <div className="w-full max-w-xl animate-fade-in-up">
                    <div className="relative group cursor-pointer">
                        <div className="absolute inset-0 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-3xl blur opacity-20 group-hover:opacity-30 transition-opacity duration-500"></div>
                        <div className="relative bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-3xl p-12 text-center overflow-hidden hover:border-indigo-500/50 transition-colors">
                            <input 
                                type="file" 
                                ref={fileInputRef}
                                accept="video/*,audio/*,image/*"
                                onChange={handleFileSelect}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                            />
                            
                            <div className="flex flex-col items-center gap-6 relative z-10 pointer-events-none">
                                <div className="p-5 bg-slate-800/50 rounded-2xl group-hover:scale-110 transition-transform duration-300 ring-1 ring-white/10">
                                    <UploadCloud className="w-10 h-10 text-indigo-400" />
                                </div>
                                <div>
                                    <h2 className="text-2xl font-bold text-white mb-2">{t.uploadTitle}</h2>
                                    <p className="text-slate-400">{t.uploadSubtitle}</p>
                                </div>
                                <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-950/50 px-3 py-1.5 rounded-full border border-slate-800">
                                    <span>MP4, MOV, MP3, JPG</span>
                                    <span className="w-1 h-1 bg-slate-700 rounded-full"></span>
                                    <span>{t.maxSize}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 2. STAGED STATE - Configuration Panel */}
            {analysisState === AnalysisState.STAGED && fileData && (
                <div className="w-full max-w-5xl animate-fade-in grid grid-cols-1 lg:grid-cols-2 gap-8">
                    
                    {/* Left: Preview - UPDATED FOR FLEXIBLE DIMENSIONS */}
                    <div className="flex flex-col gap-4">
                        <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-800 shadow-2xl group flex justify-center items-center bg-slate-950">
                            {isMediaVideo && (
                                <video 
                                    src={fileData.previewUrl} 
                                    className="max-h-[60vh] w-auto max-w-full object-contain" 
                                    controls 
                                />
                            )}
                            {isMediaImage && (
                                <img 
                                    src={fileData.previewUrl} 
                                    alt="Preview" 
                                    className="max-h-[60vh] w-auto max-w-full object-contain" 
                                />
                            )}
                            {!isMediaVideo && !isMediaImage && (
                                <div className="aspect-video w-full flex items-center justify-center bg-slate-900">
                                    <span className="text-slate-500 font-mono">Audio File Loaded</span>
                                </div>
                            )}
                            
                            <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur px-3 py-1 rounded text-xs text-white border border-white/10 pointer-events-none">
                                {fileData.file.name}
                            </div>
                            
                            <button onClick={reset} className="absolute top-4 right-4 p-2 bg-black/50 hover:bg-red-500/80 backdrop-blur rounded-lg text-white/70 hover:text-white transition-colors z-20">
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                            </button>
                        </div>
                    </div>

                    {/* Right: Strategy Control Center */}
                    <div className="bg-slate-900/50 backdrop-blur border border-slate-800 rounded-2xl p-8 flex flex-col h-full justify-between relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-4 opacity-10">
                            <Settings className="w-24 h-24 text-slate-500" />
                        </div>

                        <div className="relative z-10">
                            <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                                <Layers className="w-5 h-5 text-indigo-400" />
                                {t.configTitle}
                            </h2>

                            <div className="space-y-6">
                                {/* Mode Toggle */}
                                <div className="space-y-3">
                                    <label className="text-sm font-semibold text-slate-400 uppercase tracking-wider">{t.depthTitle}</label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <button 
                                            onClick={() => setConfig(prev => ({...prev, enableDeepThinking: false}))}
                                            className={`p-4 rounded-xl border text-left transition-all ${!config.enableDeepThinking 
                                                ? 'bg-indigo-600/10 border-indigo-500 text-white shadow-[0_0_15px_rgba(99,102,241,0.3)]' 
                                                : 'bg-slate-800/30 border-slate-700 text-slate-400 hover:bg-slate-800'}`}
                                        >
                                            <div className="flex items-center gap-2 mb-2">
                                                <Lightning className={`w-5 h-5 ${!config.enableDeepThinking ? 'text-indigo-400' : 'text-slate-500'}`} />
                                                <span className="font-bold">{t.fastMode}</span>
                                            </div>
                                            <p className="text-xs opacity-70">{t.fastDesc}</p>
                                        </button>

                                        <button 
                                            onClick={() => setConfig(prev => ({...prev, enableDeepThinking: true}))}
                                            className={`p-4 rounded-xl border text-left transition-all ${config.enableDeepThinking 
                                                ? 'bg-purple-600/10 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]' 
                                                : 'bg-slate-800/30 border-slate-700 text-slate-400 hover:bg-slate-800'}`}
                                        >
                                            <div className="flex items-center gap-2 mb-2">
                                                <BrainCircuit className={`w-5 h-5 ${config.enableDeepThinking ? 'text-purple-400' : 'text-slate-500'}`} />
                                                <span className="font-bold">{t.deepMode}</span>
                                            </div>
                                            <p className="text-xs opacity-70">{t.deepDesc}</p>
                                        </button>
                                    </div>
                                </div>

                                {/* Market Intel Toggle */}
                                <div 
                                    onClick={() => toggleConfig('enableWebSearch')}
                                    className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all ${config.enableWebSearch 
                                        ? 'bg-emerald-900/10 border-emerald-500/50' 
                                        : 'bg-slate-800/30 border-slate-700 hover:border-slate-600'}`}
                                >
                                    <div className="flex items-center gap-3">
                                        <div className={`p-2 rounded-lg ${config.enableWebSearch ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                                            <Globe className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <h3 className={`font-medium ${config.enableWebSearch ? 'text-white' : 'text-slate-400'}`}>{t.marketIntel}</h3>
                                            <p className="text-xs text-slate-500">{t.marketDesc}</p>
                                        </div>
                                    </div>
                                    <div className={`w-12 h-6 rounded-full relative transition-colors ${config.enableWebSearch ? 'bg-emerald-500' : 'bg-slate-700'}`}>
                                        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${config.enableWebSearch ? (config.language === 'ar' ? 'right-7' : 'left-7') : (config.language === 'ar' ? 'right-1' : 'left-1')}`}></div>
                                    </div>
                                </div>

                                {/* Platform Selector */}
                                <div>
                                    <label className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-2 block">{t.targetPlatform}</label>
                                    <div className="flex gap-2 flex-wrap">
                                        {['TikTok', 'Instagram Reels', 'YouTube Shorts', 'LinkedIn'].map((p) => (
                                            <button 
                                                key={p}
                                                onClick={() => setPlatform(p as any)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${config.targetPlatform === p 
                                                    ? 'bg-white text-black border-white' 
                                                    : 'bg-transparent text-slate-400 border-slate-700 hover:border-slate-500'}`}
                                            >
                                                {p}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <button 
                            onClick={startAnalysis}
                            className="mt-8 w-full py-4 bg-white hover:bg-indigo-50 text-black font-bold rounded-xl shadow-lg shadow-white/10 transition-all transform hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                        >
                            <Sparkles className="w-5 h-5 text-indigo-600" />
                            <span>{t.runAnalysis}</span>
                        </button>
                    </div>
                </div>
            )}

            {/* 3. LOADING STATE */}
            {(analysisState === AnalysisState.UPLOADING || analysisState === AnalysisState.PROCESSING || analysisState === AnalysisState.ANALYZING) && (
                <div className="w-full max-w-2xl text-center space-y-8 animate-fade-in">
                    <div className="relative w-24 h-24 mx-auto">
                        <div className="absolute inset-0 border-4 border-slate-800 rounded-full"></div>
                        <div className="absolute inset-0 border-4 border-t-indigo-500 border-r-indigo-500 border-b-transparent border-l-transparent rounded-full animate-spin"></div>
                        <div className="absolute inset-4 bg-indigo-500/20 rounded-full blur-xl animate-pulse"></div>
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-white mb-2">{statusMessage}</h2>
                        <p className="text-slate-400">
                           {t.processing}
                        </p>
                    </div>
                    <div className="max-w-md mx-auto h-1 bg-slate-800 rounded-full overflow-hidden" dir="ltr">
                        <div className="h-full bg-indigo-500 w-1/3 animate-loading-bar"></div>
                    </div>
                </div>
            )}

            {/* 4. RESULTS STATE */}
            {analysisState === AnalysisState.COMPLETE && analysisResult && (
                <div className="w-full">
                    <div className="flex justify-between items-center mb-8 border-b border-slate-800 pb-6">
                        <button onClick={reset} className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={config.language === 'ar' ? 'rotate-180' : ''}><path d="m15 18-6-6 6-6"/></svg>
                            {t.backToUpload}
                        </button>
                        <div className="flex gap-4">
                             {config.enableDeepThinking && (
                                 <span className="flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs">
                                     <BrainCircuit className="w-3 h-3" /> {t.deepMode}
                                 </span>
                             )}
                             {config.enableWebSearch && (
                                 <span className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                                     <Globe className="w-3 h-3" /> {t.marketIntel}
                                 </span>
                             )}
                        </div>
                    </div>
                    <AnalysisView 
                        analysis={analysisResult} 
                        language={config.language} 
                    />
                </div>
            )}

            {/* Error Toast */}
            {errorMsg && (
                <div className="fixed bottom-8 right-8 max-w-md bg-red-950/90 border border-red-500/50 text-red-200 p-6 rounded-xl shadow-2xl backdrop-blur flex flex-col gap-3 animate-fade-in-up z-50">
                    <div className="flex items-center gap-3">
                         <AlertCircle className="w-6 h-6 text-red-500 flex-shrink-0" />
                         <h3 className="font-bold text-red-100">{t.analysisHalted}</h3>
                         <button onClick={() => setErrorMsg(null)} className="ml-auto hover:text-white">✕</button>
                    </div>
                    <p className="text-sm opacity-90 break-words">{errorMsg}</p>
                    <button 
                        onClick={() => { setErrorMsg(null); setAnalysisState(AnalysisState.STAGED); }}
                        className="text-xs bg-red-500/20 hover:bg-red-500/30 text-red-200 py-2 px-4 rounded-lg transition-colors w-fit"
                    >
                        {t.tryAgain}
                    </button>
                </div>
            )}

            {/* ERROR STATE SCREEN */}
            {analysisState === AnalysisState.ERROR && !fileData && (
                <div className="w-full max-w-xl text-center">
                    <div className="bg-red-900/10 border border-red-500/20 p-8 rounded-2xl">
                         <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
                         <h2 className="text-xl font-bold text-white mb-2">{t.criticalError}</h2>
                         <p className="text-slate-400 mb-6">{errorMsg || "An unexpected system failure occurred."}</p>
                         <button onClick={reset} className="px-6 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-white transition-colors">{t.returnBase}</button>
                    </div>
                </div>
            )}

        </main>
      </div>
      
      {/* Global Styles for Animations */}
      <style>{`
        @keyframes loading-bar {
            0% { transform: translateX(-100%); }
            100% { transform: translateX(300%); }
        }
        .animate-loading-bar {
            animation: loading-bar 2s infinite linear;
        }
        @keyframes fade-in {
            from { opacity: 0; }
            to { opacity: 1; }
        }
        .animate-fade-in {
            animation: fade-in 0.5s ease-out forwards;
        }
        @keyframes fade-in-up {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in-up {
            animation: fade-in-up 0.5s ease-out forwards;
        }
      `}</style>
    </div>
  );
};

export default App;