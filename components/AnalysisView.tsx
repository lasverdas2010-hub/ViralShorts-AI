
import React, { useState, useEffect, useRef } from 'react';
import { VideoAnalysis, Language, ScriptResult, ScriptModifiers, HumorStyle, LoopStyle, AlternateHook } from '../types';
import IdeaCard from './IdeaCard';
import { BarChart, Bar, ResponsiveContainer, Cell } from 'recharts';
import { Sparkles, BrainCircuit, Globe, AlertCircle, Layers, PlayCircle, FileText, Table, Repeat, Heart, Smile, Maximize, Undo, Redo, RotateCcw, Laugh, Anchor, Volume2, StopCircle } from './Icons';
import { translations } from '../translations';
import { generateScript, translateScriptContent, modifyScriptStyle, modifyScriptLoop, regenerateScriptWithHook, generateSpeech } from '../services/geminiService';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import * as XLSX from "xlsx";

interface AnalysisViewProps {
  analysis: VideoAnalysis;
  language: Language;
}

// Expanded Voice List (Gemini & Journey)
const GEMINI_VOICES = [
  "Puck", "Charon", "Kore", "Fenrir", "Zephyr", // Standard Gemini
  "Aoede", "Leda", "Orus", "Pacamara", "Algenib", // Extended/Journey if available
  "Umbriel", "Iapetus", "Erinome"
];

const AnalysisView: React.FC<AnalysisViewProps> = ({ analysis, language }) => {
  const t = translations[language];
  const [isChartMounted, setIsChartMounted] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement>(null);

  // New State for Script Generation
  const [optimusMode, setOptimusMode] = useState(false);
  
  // New State for Modifiers
  const [modifiers, setModifiers] = useState<ScriptModifiers>({
    isLooping: false,
    isEmotional: false,
    isHumorous: false,
    useZoomSplits: false
  });

  const [selectedIdeaIndex, setSelectedIdeaIndex] = useState<number | null>(null);
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  
  // HISTORY STATE MANAGEMENT
  const [scriptHistory, setScriptHistory] = useState<ScriptResult[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1); // Points to the currently displayed script in history
  
  // Derived state for the current script being viewed
  const currentScript = historyIndex >= 0 ? scriptHistory[historyIndex] : null;

  // currentScriptLang tracks the language of the *current* script in view
  const [currentScriptLang, setCurrentScriptLang] = useState<Language>(language);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isModifying, setIsModifying] = useState(false); // For humor/loop application
  const [modificationType, setModificationType] = useState<string>(""); // "humor", "loop", "hook"

  const [scriptError, setScriptError] = useState<string | null>(null);
  const scriptRef = useRef<HTMLDivElement>(null);

  // Audio State
  const [selectedVoice, setSelectedVoice] = useState<string>('Puck');
  const [selectedAudioModel, setSelectedAudioModel] = useState<string>('gemini-2.5-flash-preview-tts');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // UI State for Dropdowns (Click vs Hover)
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  const toggleDropdown = (menu: string) => {
      setOpenDropdown(prev => prev === menu ? null : menu);
  };

  // Close dropdowns on outside click
  useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
          if ((event.target as HTMLElement).closest('.dropdown-container') === null) {
              setOpenDropdown(null);
          }
      };
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // SAFETY MOUNT: Prevents the chart from ever seeing a 0-width container
  useEffect(() => {
    const timer = setTimeout(() => {
        setIsChartMounted(true);
    }, 500); // Wait 500ms for layout to settle
    return () => clearTimeout(timer);
  }, []);

  // Update script language state when main app language changes, only if no script generated yet
  useEffect(() => {
      if (!currentScript) {
          setCurrentScriptLang(language);
      }
  }, [language, currentScript]);

  const toggleModifier = (key: keyof ScriptModifiers) => {
      setModifiers(prev => ({
          ...prev,
          [key]: !prev[key]
      }));
  };

  // Audio Logic
  const stopAudio = () => {
      if (audioSourceRef.current) {
          try {
              audioSourceRef.current.stop();
          } catch (e) {
              // ignore
          }
          audioSourceRef.current = null;
      }
      setIsPlayingAudio(false);
  };

  // Helper to decode Base64 string to ArrayBuffer
  const base64ToArrayBuffer = (base64: string) => {
      const binaryString = atob(base64);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
          bytes[i] = binaryString.charCodeAt(i);
      }
      return bytes;
  };

  // Custom PCM Decoder (Raw Int16 to Float32 AudioBuffer)
  // Gemini API returns raw PCM 16-bit 24kHz Mono data (no headers)
  const createAudioBufferFromPCM = (data: Uint8Array, ctx: AudioContext): AudioBuffer => {
      const pcm16 = new Int16Array(data.buffer);
      const sampleRate = 24000; // Gemini default
      const numChannels = 1; // Gemini default
      
      const audioBuffer = ctx.createBuffer(numChannels, pcm16.length, sampleRate);
      const channelData = audioBuffer.getChannelData(0);
      
      for (let i = 0; i < pcm16.length; i++) {
          // Normalize Int16 to Float32 range [-1.0, 1.0]
          channelData[i] = pcm16[i] / 32768.0;
      }
      
      return audioBuffer;
  };

  const handlePlayAudio = async () => {
      if (!currentScript) return;
      
      if (isPlayingAudio) {
          stopAudio();
          return;
      }

      setIsGeneratingAudio(true);
      setScriptError(null);
      
      try {
          // Initialize AudioContext
          if (!audioContextRef.current) {
              audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({sampleRate: 24000});
          }

          // Concatenate all spoken text
          const fullText = currentScript.editPoints.map(p => p.spokenText).join(". ");
          
          console.log(`Requesting Audio: Model=${selectedAudioModel}, Voice=${selectedVoice}`);

          // Generate raw audio (Base64 string)
          const base64Audio = await generateSpeech(fullText, selectedVoice, selectedAudioModel);
          
          // Decode Base64 to Raw Bytes
          const rawBytes = base64ToArrayBuffer(base64Audio);
          
          // Manually decode PCM data to AudioBuffer
          const audioBuffer = createAudioBufferFromPCM(rawBytes, audioContextRef.current);
          
          // Play
          const source = audioContextRef.current.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(audioContextRef.current.destination);
          
          source.onended = () => setIsPlayingAudio(false);
          
          audioSourceRef.current = source;
          source.start();
          setIsPlayingAudio(true);

      } catch (err: any) {
          console.error("Audio generation failed", err);
          setScriptError(`Audio Error: ${err.message || "Unknown error occurred during generation"}`);
      } finally {
          setIsGeneratingAudio(false);
      }
  };


  const handleIdeaSelect = async (index: number) => {
      if (isGeneratingScript) return;
      
      setSelectedIdeaIndex(index);
      setIsGeneratingScript(true);
      
      // Reset History when a new Idea is selected
      setScriptHistory([]);
      setHistoryIndex(-1);
      
      setScriptError(null);
      setCurrentScriptLang(language);

      try {
          await new Promise(r => setTimeout(r, 500));
          
          const idea = analysis.shortIdeas[index];
          // PASS MODIFIERS TO SERVICE
          const result = await generateScript(analysis, idea, optimusMode, language, modifiers);
          
          // Initial Push to History
          setScriptHistory([result]);
          setHistoryIndex(0);
          
          setTimeout(() => {
              scriptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 100);

      } catch (err: any) {
          console.error("Script gen error", err);
          setScriptError(t.failedProcess);
      } finally {
          setIsGeneratingScript(false);
      }
  };

  // HISTORY NAVIGATION
  const handleUndo = () => {
      if (historyIndex > 0) {
          setHistoryIndex(prev => prev - 1);
          stopAudio();
      }
  };

  const handleRedo = () => {
      if (historyIndex < scriptHistory.length - 1) {
          setHistoryIndex(prev => prev + 1);
          stopAudio();
      }
  };

  const handleResetToInitial = () => {
      if (scriptHistory.length > 0) {
          setHistoryIndex(0);
          stopAudio();
      }
  };

  // HOOK MODIFICATION
  const handleApplyHook = async (newHook: AlternateHook) => {
      if (!currentScript) return;
      
      setIsModifying(true);
      setModificationType("hook");
      stopAudio();
      setOpenDropdown(null);
      try {
          const result = await regenerateScriptWithHook(currentScript, newHook, currentScriptLang, analysis);
          const newHistory = scriptHistory.slice(0, historyIndex + 1);
          newHistory.push(result);
          setScriptHistory(newHistory);
          setHistoryIndex(newHistory.length - 1);
      } catch (err) {
          console.error("Hook regeneration failed", err);
          setScriptError("Failed to restructure narrative.");
      } finally {
          setIsModifying(false);
      }
  };

  // HUMOR MODIFICATION
  const handleApplyHumor = async (style: HumorStyle) => {
      if (!currentScript) return;
      
      setIsModifying(true);
      setModificationType("humor");
      stopAudio();
      setOpenDropdown(null);
      try {
          const result = await modifyScriptStyle(currentScript, style, currentScriptLang, analysis);
          const newHistory = scriptHistory.slice(0, historyIndex + 1);
          newHistory.push(result);
          setScriptHistory(newHistory);
          setHistoryIndex(newHistory.length - 1);
      } catch (err) {
          console.error("Humor modification failed", err);
          setScriptError("Failed to apply humor style.");
      } finally {
          setIsModifying(false);
      }
  };

  // LOOP MODIFICATION
  const handleApplyLoop = async (style: LoopStyle) => {
    if (!currentScript) return;
    
    setIsModifying(true);
    setModificationType("loop");
    stopAudio();
    setOpenDropdown(null);
    try {
        const result = await modifyScriptLoop(currentScript, style, currentScriptLang);
        const newHistory = scriptHistory.slice(0, historyIndex + 1);
        newHistory.push(result);
        setScriptHistory(newHistory);
        setHistoryIndex(newHistory.length - 1);
    } catch (err) {
        console.error("Loop modification failed", err);
        setScriptError("Failed to apply loop strategy.");
    } finally {
        setIsModifying(false);
    }
};

  const handleScriptLanguageChange = async (targetLang: Language) => {
      if (targetLang === currentScriptLang || !currentScript) return;
      
      setIsTranslating(true);
      stopAudio();
      setOpenDropdown(null);
      try {
          const translated = await translateScriptContent(currentScript, targetLang);
          const newHistory = scriptHistory.slice(0, historyIndex + 1);
          newHistory.push(translated);
          setScriptHistory(newHistory);
          setHistoryIndex(newHistory.length - 1);
          setCurrentScriptLang(targetLang);
      } catch (err) {
          console.error("Translation failed", err);
      } finally {
          setIsTranslating(false);
      }
  };

  const copyScript = () => {
      if (currentScript) {
          navigator.clipboard.writeText(currentScript.content);
      }
  };

  const handleDownloadWord = async () => {
    if (!currentScript) return;

    const doc = new Document({
        sections: [{
            properties: {},
            children: [
                new Paragraph({
                    text: currentScript.title,
                    heading: HeadingLevel.TITLE,
                    spacing: { after: 200 },
                }),
                new Paragraph({
                    text: `${t.audioVoiceover} Script (${currentScriptLang.toUpperCase()})`,
                    heading: HeadingLevel.HEADING_2,
                    spacing: { after: 200 },
                }),
                ...currentScript.editPoints.map(point => 
                    new Paragraph({
                        children: [new TextRun({ text: point.spokenText, size: 24 })], // 12pt font
                        spacing: { after: 120 },
                    })
                )
            ],
        }],
    });

    const blob = await Packer.toBlob(doc);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${currentScript.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_audio_${currentScriptLang}.docx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadExcel = () => {
    if (!currentScript) return;

    const data = currentScript.editPoints.map(point => ({
        [t.timecode]: `${point.start} - ${point.end}`,
        [t.visualInstruction]: point.visualCue,
        [t.audioVoiceover]: point.spokenText
    }));

    const ws = XLSX.utils.json_to_sheet(data, { header: [t.timecode, t.visualInstruction, t.audioVoiceover] });
    
    // Set column widths
    const wscols = [
        { wch: 20 }, // Timecode
        { wch: 50 }, // Visual
        { wch: 60 }  // Audio
    ];
    ws['!cols'] = wscols;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Shot List");
    
    XLSX.writeFile(wb, `${currentScript.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_shotlist_${currentScriptLang}.xlsx`);
  };

  const chartData = [
    { name: 'Hook', value: analysis.viralityScore > 80 ? 95 : 70 },
    { name: 'Pacing', value: analysis.viralityScore > 60 ? 85 : 60 },
    { name: 'Trend', value: analysis.viralityScore },
    { name: 'Audio', value: analysis.viralityScore > 70 ? 80 : 50 },
  ];

  const keyMoments = analysis.keyMoments || [];
  const shortIdeas = analysis.shortIdeas || [];
  const alternateHooks = analysis.alternateHooks || [];

  return (
    <div className="w-full space-y-8 animate-fade-in pb-20">
      
      {/* Top Section: Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Main Analysis Card */}
        <div className="lg:col-span-8 bg-slate-900/50 backdrop-blur-md border border-slate-800 rounded-2xl p-8 shadow-2xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
             <Sparkles className="w-32 h-32" />
          </div>

          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-indigo-500/20 rounded-lg">
                <BrainCircuit className="w-6 h-6 text-indigo-400" />
            </div>
            <h2 className="text-2xl font-bold text-white">{t.geminiDeconstruction}</h2>
          </div>
          
          <div className="space-y-6 relative z-10">
             <div>
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">{t.coreNarrative}</h3>
                <p className="text-xl text-white font-medium leading-relaxed font-light">{analysis.mainTopic}</p>
             </div>
             
             <div className="bg-slate-950/50 rounded-xl p-4 border border-slate-800/50">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">{t.structureSummary}</h3>
                <p className="text-slate-300 leading-relaxed text-sm">{analysis.summary}</p>
             </div>

             <div>
                 <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">{t.keyMoments}</h3>
                 <div className="flex flex-wrap gap-2">
                     {keyMoments.length > 0 ? keyMoments.map((moment, idx) => (
                         <span key={idx} className="bg-slate-800/80 text-indigo-200 text-xs px-3 py-1.5 rounded-md border border-slate-700/50 hover:border-indigo-500/50 transition-colors cursor-default">
                             {moment}
                         </span>
                     )) : (
                         <span className="text-slate-500 text-xs italic">{t.noKeyMoments}</span>
                     )}
                 </div>
             </div>
          </div>
        </div>

        {/* Sidebar: Score & Sentiment */}
        <div className="lg:col-span-4 space-y-6">
             {/* Virality Score */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between h-auto min-h-[250px]">
                <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wider">{t.viralityScore}</h2>
                    <Sparkles className="w-4 h-4 text-purple-400" />
                </div>
                
                <div className="flex items-baseline gap-1 my-2">
                    <span className="text-6xl font-black text-white tracking-tighter">
                        {analysis.viralityScore}
                    </span>
                    <span className="text-lg text-slate-600 font-medium">/100</span>
                </div>

                {/* CHART CONTAINER WITH STRICT DIMENSIONS */}
                <div 
                    ref={chartContainerRef} 
                    className="h-32 w-full mt-4 bg-slate-950/20 rounded-lg overflow-hidden relative"
                    style={{ minHeight: '130px', minWidth: '100%', display: 'block' }}
                >
                    {isChartMounted ? (
                        <div className="absolute inset-0">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chartData}>
                                    <Bar dataKey="value" radius={[2, 2, 0, 0]}>
                                        {chartData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#6366f1' : '#a855f7'} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        /* Placeholder while mounting - Prevents width(-1) error */
                        <div className="w-full h-full animate-pulse bg-slate-800/20 rounded-sm"></div>
                    )}
                </div>
            </div>

            {/* Sentiment Tag */}
            <div className="bg-gradient-to-br from-indigo-900/50 to-purple-900/20 border border-indigo-500/20 rounded-2xl p-6">
                <h3 className="text-xs font-bold text-indigo-300 uppercase tracking-wider mb-1">{t.detectedMood}</h3>
                <p className="text-2xl font-semibold text-white">{analysis.sentiment}</p>
            </div>
        </div>
      </div>

      {/* Market Intel Section */}
      {analysis.marketIntel && (
          <div className="bg-slate-900/40 border border-emerald-500/20 rounded-2xl p-6 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500/50"></div>
              <div className="flex items-start gap-4">
                  <div className="p-3 bg-emerald-500/10 rounded-xl flex-shrink-0">
                      <Globe className="w-6 h-6 text-emerald-400" />
                  </div>
                  <div className="flex-1">
                      <h3 className="text-lg font-bold text-white mb-1">{t.marketIntelDetected}</h3>
                      <p className="text-slate-400 text-sm mb-4">{t.marketIntelDesc}</p>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                               {analysis.marketIntel.relevantLinks.map((link, i) => (
                                   <a 
                                     key={i} 
                                     href={link.uri} 
                                     target="_blank" 
                                     rel="noreferrer"
                                     className="flex items-center gap-2 text-sm text-emerald-300/80 hover:text-emerald-300 hover:underline truncate"
                                    >
                                       <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 flex-shrink-0"></span>
                                       {link.title}
                                   </a>
                               ))}
                          </div>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* Strategic Angles & Script Generation */}
      <div className="pt-8">
        {/* Header with Optimus Toggle AND NEW MODIFIERS */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between mb-8 gap-6">
            <div>
                <h2 className="text-3xl font-bold text-white">{t.strategicAngles}</h2>
                <p className="text-slate-400 text-sm mt-1">{t.clickToGenerate}</p>
            </div>
            
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4">
                
                {/* CREATIVE CONTROLS (NEW) */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-1 flex items-center gap-1 overflow-x-auto">
                    
                    <button 
                        onClick={() => toggleModifier('isLooping')}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${modifiers.isLooping ? 'bg-cyan-900/50 text-cyan-400 border border-cyan-500/30' : 'text-slate-500 hover:bg-slate-800'}`}
                        title="Force Perfect Loop"
                    >
                        <Repeat className="w-4 h-4" />
                        {t.perfectLoop}
                    </button>

                    <button 
                         onClick={() => toggleModifier('isHumorous')}
                         className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${modifiers.isHumorous ? 'bg-pink-900/50 text-pink-400 border border-pink-500/30' : 'text-slate-500 hover:bg-slate-800'}`}
                         title="Inject Humor"
                    >
                        <Smile className="w-4 h-4" />
                        {t.humorous}
                    </button>

                    <button 
                         onClick={() => toggleModifier('isEmotional')}
                         className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${modifiers.isEmotional ? 'bg-red-900/50 text-red-400 border border-red-500/30' : 'text-slate-500 hover:bg-slate-800'}`}
                         title="Focus on Emotion"
                    >
                        <Heart className="w-4 h-4" />
                        {t.emotional}
                    </button>

                    <button 
                         onClick={() => toggleModifier('useZoomSplits')}
                         className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${modifiers.useZoomSplits ? 'bg-emerald-900/50 text-emerald-400 border border-emerald-500/30' : 'text-slate-500 hover:bg-slate-800'}`}
                         title="Maximize Assets"
                    >
                        <Maximize className="w-4 h-4" />
                        {t.maximizeAssets}
                    </button>

                </div>

                <div className="h-8 w-px bg-slate-800 hidden md:block"></div>

                {/* Optimus Mode Toggle */}
                <button 
                    onClick={() => setOptimusMode(!optimusMode)}
                    className={`relative flex items-center gap-4 px-4 py-2 rounded-xl border transition-all duration-300 group overflow-hidden ${optimusMode ? 'bg-amber-900/20 border-amber-500/50' : 'bg-slate-900 border-slate-700'}`}
                >
                    {/* Background Glow */}
                    {optimusMode && (
                        <div className="absolute inset-0 bg-amber-500/10 blur-xl"></div>
                    )}
                    
                    <div className={`p-2 rounded-lg transition-colors ${optimusMode ? 'bg-amber-500 text-black' : 'bg-slate-800 text-slate-400'}`}>
                        <Layers className="w-5 h-5" />
                    </div>
                    <div className="text-left z-10">
                        <h3 className={`font-bold text-sm ${optimusMode ? 'text-amber-400' : 'text-slate-300'}`}>{t.optimusMode}</h3>
                    </div>
                    
                    {/* Toggle Switch Visual */}
                    <div className={`w-10 h-6 rounded-full ml-2 relative transition-colors ${optimusMode ? 'bg-amber-500' : 'bg-slate-700'}`}>
                        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all shadow-md ${optimusMode ? 'right-1' : 'left-1'}`}></div>
                    </div>
                </button>
            </div>
        </div>
        
        {/* Interactive Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {shortIdeas.map((idea, index) => (
                <IdeaCard 
                    key={index} 
                    idea={idea} 
                    index={index} 
                    language={language}
                    onClick={() => handleIdeaSelect(index)}
                    isSelected={selectedIdeaIndex === index}
                />
            ))}
        </div>

        {/* Script Generation Section */}
        <div ref={scriptRef} className="mt-12 scroll-mt-24">
            {isGeneratingScript && (
                <div className="w-full py-16 bg-slate-900/30 border border-slate-800 rounded-2xl flex flex-col items-center justify-center animate-fade-in">
                    <div className="w-12 h-12 border-4 border-slate-700 border-t-amber-500 rounded-full animate-spin mb-4"></div>
                    <h3 className="text-xl font-bold text-white animate-pulse">{t.generatingScript}</h3>
                    <p className="text-slate-500 text-sm mt-2">{optimusMode ? "Optimus Director AI is crafting shot list..." : "Writing draft..."}</p>
                </div>
            )}

            {scriptError && (
                 <div className="w-full p-6 bg-red-900/20 border border-red-500/30 rounded-2xl flex items-center gap-4 text-red-200">
                     <AlertCircle className="w-6 h-6" />
                     <p>{scriptError}</p>
                 </div>
            )}

            {!isGeneratingScript && currentScript && (
                <div className="animate-fade-in-up bg-[#0B1120] border border-slate-800 rounded-2xl shadow-2xl overflow-visible ring-1 ring-white/5">
                    
                    {/* NEW: Edit History Toolbar (Version Control) */}
                    <div className="bg-slate-950 border-b border-slate-800 p-2 flex items-center justify-between rounded-t-2xl">
                        <div className="flex items-center gap-2">
                             <div className="flex items-center bg-slate-900 rounded-lg p-1 border border-slate-800">
                                <button 
                                    onClick={handleUndo} 
                                    disabled={historyIndex <= 0 || isModifying || isTranslating}
                                    className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                    title={t.undo}
                                >
                                    <Undo className="w-4 h-4" />
                                </button>
                                <div className="px-3 text-xs font-mono text-slate-500 select-none">
                                    {t.version} {historyIndex + 1}/{scriptHistory.length}
                                </div>
                                <button 
                                    onClick={handleRedo}
                                    disabled={historyIndex >= scriptHistory.length - 1 || isModifying || isTranslating}
                                    className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                    title={t.redo}
                                >
                                    <Redo className="w-4 h-4" />
                                </button>
                             </div>
                             
                             <button 
                                onClick={handleResetToInitial}
                                disabled={historyIndex === 0 || isModifying || isTranslating}
                                className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-900 rounded-lg transition-colors disabled:opacity-30"
                             >
                                <RotateCcw className="w-3 h-3" />
                                {t.initialVersion}
                             </button>
                        </div>

                        {/* Status for modification */}
                        {(isModifying || isTranslating) && (
                            <div className="flex items-center gap-2 text-xs text-amber-400 animate-pulse font-bold px-4">
                                <div className="w-2 h-2 bg-amber-400 rounded-full"></div>
                                {isTranslating ? t.translating : 
                                    (modificationType === "loop" ? t.applyingLoop : 
                                    (modificationType === "hook" ? t.reforgingNarrative : t.modifying))}
                            </div>
                        )}
                    </div>

                    {/* Script Header (Title & Meta) */}
                    <div className="bg-slate-900/80 backdrop-blur p-6 border-b border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                        <div className="flex-1">
                            <div className="flex items-center gap-3 mb-1">
                                <h3 className="text-2xl font-bold text-white">{t.scriptGenerated}</h3>
                                {optimusMode && (
                                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[10px] font-bold border border-amber-500/30 uppercase tracking-wide">
                                        Director Mode
                                    </span>
                                )}
                            </div>
                            <p className="text-slate-400 text-sm">{currentScript.title}</p>
                        </div>
                    </div>
                    
                    {/* === TOOLBAR CONTAINER === */}
                    <div className="flex flex-col relative z-20">

                        {/* 1. CREATIVE DECK (Top Level) */}
                        <div className="bg-indigo-950/20 border-b border-indigo-500/20 px-6 py-4">
                             <div className="flex items-center gap-2 mb-3">
                                <Sparkles className="w-3 h-3 text-indigo-400" />
                                <span className="text-xs font-bold text-indigo-300 uppercase tracking-widest">{t.creativeControls}</span>
                             </div>

                             <div className="flex flex-wrap items-center gap-4">
                                 
                                 {/* HOOK DOCTOR dropdown-container */}
                                 {alternateHooks.length > 0 && (
                                    <div className="relative dropdown-container">
                                        <button 
                                            onClick={() => toggleDropdown('hook')}
                                            disabled={isModifying || isTranslating} 
                                            className="flex items-center gap-2 px-4 py-2 bg-amber-900/20 border border-amber-500/30 rounded-lg text-xs font-bold text-amber-300 hover:bg-amber-900/40 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap shadow-lg shadow-amber-900/10"
                                        >
                                            <Anchor className="w-3 h-3" />
                                            <span>{t.changeHook}</span>
                                            <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${openDropdown === 'hook' ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6"/></svg>
                                        </button>
                                        
                                        {openDropdown === 'hook' && (
                                            <div className="absolute left-0 top-full mt-2 w-72 z-50 animate-fade-in">
                                                <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-y-auto max-h-[300px] ring-1 ring-white/10 custom-scrollbar">
                                                    <div className="px-4 py-2 text-[10px] uppercase text-slate-500 font-bold border-b border-slate-800 bg-slate-950/80 sticky top-0 z-10">
                                                        {t.availableHooks}
                                                    </div>
                                                    {alternateHooks.map((hook, idx) => (
                                                        <button 
                                                            key={idx}
                                                            onClick={() => handleApplyHook(hook)}
                                                            className="w-full text-left px-4 py-3 text-sm hover:bg-slate-800 transition-colors text-slate-300 hover:text-white border-b border-slate-800/50 last:border-0"
                                                        >
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500/50 flex-shrink-0"></span>
                                                                <span className="text-amber-200 font-bold text-xs uppercase">{hook.angle}</span>
                                                            </div>
                                                            <p className="text-[10px] text-slate-500 italic mb-2 leading-tight">{hook.whyItWorks}</p>
                                                            
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <div className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-400">
                                                                    {hook.visualStart}
                                                                </div>
                                                            </div>
                                                            <p className="text-xs text-slate-400 line-clamp-2">"{hook.hookText}"</p>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                 )}

                                 {/* HUMOR DROPDOWN dropdown-container */}
                                 <div className="relative dropdown-container">
                                    <button 
                                        onClick={() => toggleDropdown('humor')}
                                        disabled={isModifying || isTranslating} 
                                        className="flex items-center gap-2 px-4 py-2 bg-purple-900/20 border border-purple-500/30 rounded-lg text-xs font-bold text-purple-300 hover:bg-purple-900/40 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap shadow-lg shadow-purple-900/10"
                                    >
                                        <Laugh className="w-3 h-3" />
                                        <span>{t.addHumor}</span>
                                        <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${openDropdown === 'humor' ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6"/></svg>
                                    </button>
                                    {openDropdown === 'humor' && (
                                        <div className="absolute left-0 top-full mt-2 w-56 z-50 animate-fade-in">
                                            <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden ring-1 ring-white/10">
                                                <div className="px-4 py-2 text-[10px] uppercase text-slate-500 font-bold border-b border-slate-800 bg-slate-950/80">
                                                    Select Style
                                                </div>
                                                {[
                                                    { code: 'witty', label: t.humorWitty },
                                                    { code: 'sarcastic', label: t.humorSarcastic },
                                                    { code: 'slapstick', label: t.humorSlapstick },
                                                    { code: 'relatable', label: t.humorRelatable }
                                                ].map((style) => (
                                                    <button 
                                                        key={style.code}
                                                        onClick={() => handleApplyHumor(style.code as HumorStyle)}
                                                        className="w-full text-left px-4 py-3 text-sm hover:bg-slate-800 transition-colors text-slate-300 hover:text-white border-b border-slate-800/50 last:border-0 flex items-center gap-2"
                                                    >
                                                        <span className="w-1.5 h-1.5 rounded-full bg-purple-500/50"></span>
                                                        {style.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                 </div>

                                 {/* LOOP DROPDOWN dropdown-container */}
                                 <div className="relative dropdown-container">
                                    <button 
                                        onClick={() => toggleDropdown('loop')}
                                        disabled={isModifying || isTranslating} 
                                        className="flex items-center gap-2 px-4 py-2 bg-cyan-900/20 border border-cyan-500/30 rounded-lg text-xs font-bold text-cyan-300 hover:bg-cyan-900/40 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap shadow-lg shadow-cyan-900/10"
                                    >
                                        <Repeat className="w-3 h-3" />
                                        <span>{t.addLoop}</span>
                                        <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${openDropdown === 'loop' ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6"/></svg>
                                    </button>
                                    {openDropdown === 'loop' && (
                                        <div className="absolute left-0 top-full mt-2 w-56 z-50 animate-fade-in">
                                            <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden ring-1 ring-white/10">
                                                <div className="px-4 py-2 text-[10px] uppercase text-slate-500 font-bold border-b border-slate-800 bg-slate-950/80">
                                                    Select Loop Strategy
                                                </div>
                                                {[
                                                    { code: 'sentence', label: t.loopSentence },
                                                    { code: 'visual', label: t.loopVisual },
                                                    { code: 'cyclic', label: t.loopCyclic },
                                                    { code: 'rhythm', label: t.loopRhythm }
                                                ].map((style) => (
                                                    <button 
                                                        key={style.code}
                                                        onClick={() => handleApplyLoop(style.code as LoopStyle)}
                                                        className="w-full text-left px-4 py-3 text-sm hover:bg-slate-800 transition-colors text-slate-300 hover:text-white border-b border-slate-800/50 last:border-0 flex items-center gap-2"
                                                    >
                                                         <span className="w-1.5 h-1.5 rounded-full bg-cyan-500/50"></span>
                                                        {style.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                 </div>
                             </div>
                        </div>

                        {/* 2. UTILITY DECK (Bottom Level) */}
                        <div className="bg-slate-950 px-6 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 z-10 relative">
                             
                             {/* Language Switcher for Script (Left) */}
                             <div className="flex items-center gap-4">
                                <div className="relative dropdown-container">
                                    <button 
                                        onClick={() => toggleDropdown('lang')}
                                        disabled={isTranslating || isModifying} 
                                        className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs font-bold text-slate-300 hover:border-indigo-500 hover:text-white transition-colors disabled:opacity-50"
                                    >
                                        <Globe className="w-3 h-3" />
                                        <span className="uppercase">{currentScriptLang}</span>
                                        {isTranslating ? (
                                            <div className="w-3 h-3 border-2 border-slate-500 border-t-white rounded-full animate-spin ml-1"></div>
                                        ) : (
                                            <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${openDropdown === 'lang' ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6"/></svg>
                                        )}
                                    </button>
                                    {openDropdown === 'lang' && (
                                        <div className="absolute left-0 bottom-full mb-2 w-32 z-50 animate-fade-in">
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
                                                        onClick={() => handleScriptLanguageChange(lang.code as Language)}
                                                        className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-800 transition-colors ${currentScriptLang === lang.code ? 'text-indigo-400 font-bold' : 'text-slate-300'}`}
                                                    >
                                                        {lang.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* AUDIO PREVIEW SECTION (NEW CLICK-TO-TOGGLE) */}
                                <div className="h-4 w-px bg-slate-800"></div>
                                
                                <div className="flex items-center gap-2">
                                     {/* Audio Model Selector */}
                                     <div className="relative dropdown-container">
                                         <button 
                                            onClick={() => toggleDropdown('audioModel')}
                                            disabled={isPlayingAudio} 
                                            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/50 border border-slate-700 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-50"
                                         >
                                             <span className="text-slate-500 uppercase text-[10px] font-bold tracking-wider">{t.model}:</span>
                                             <span className="max-w-[100px] truncate">
                                                {selectedAudioModel === 'gemini-2.5-flash-preview-tts' ? 'Flash 2.5 TTS' : 'Pro 2.5 TTS'}
                                             </span>
                                             <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${openDropdown === 'audioModel' ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6"/></svg>
                                         </button>
                                         
                                         {openDropdown === 'audioModel' && (
                                             <div className="absolute left-0 bottom-full mb-2 w-56 z-50 animate-fade-in">
                                                 <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-xl overflow-hidden">
                                                     <div className="px-4 py-2 text-[10px] uppercase text-slate-500 font-bold border-b border-slate-800 bg-slate-950/80">
                                                        Select Audio Model
                                                     </div>
                                                     {[
                                                        { id: 'gemini-2.5-flash-preview-tts', label: 'Flash 2.5 TTS (Fast)' },
                                                        { id: 'gemini-2.5-pro-preview-tts', label: 'Pro 2.5 TTS (High Quality)' }
                                                     ].map((m) => (
                                                         <button 
                                                             key={m.id}
                                                             onClick={() => { setSelectedAudioModel(m.id); setOpenDropdown(null); }}
                                                             className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-800 transition-colors border-b border-slate-800/50 last:border-0 ${selectedAudioModel === m.id ? 'text-indigo-400 font-bold' : 'text-slate-300'}`}
                                                         >
                                                             {m.label}
                                                         </button>
                                                     ))}
                                                 </div>
                                             </div>
                                         )}
                                     </div>

                                     {/* Voice Selector */}
                                     <div className="relative dropdown-container">
                                         <button 
                                            onClick={() => toggleDropdown('voice')}
                                            disabled={isPlayingAudio} 
                                            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/50 border border-slate-700 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-50"
                                         >
                                             <span className="text-slate-500 uppercase text-[10px] font-bold tracking-wider">{t.voice}:</span>
                                             <span>{selectedVoice}</span>
                                             <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${openDropdown === 'voice' ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6"/></svg>
                                         </button>
                                         
                                         {openDropdown === 'voice' && (
                                             <div className="absolute left-0 bottom-full mb-2 w-48 z-50 animate-fade-in">
                                                 <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-xl overflow-hidden max-h-[300px] overflow-y-auto custom-scrollbar">
                                                     <div className="px-4 py-2 text-[10px] uppercase text-slate-500 font-bold border-b border-slate-800 bg-slate-950/80 sticky top-0">
                                                        Select Voice
                                                     </div>
                                                     {GEMINI_VOICES.map((v) => (
                                                         <button 
                                                             key={v}
                                                             onClick={() => { setSelectedVoice(v); setOpenDropdown(null); }}
                                                             className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-800 transition-colors border-b border-slate-800/50 last:border-0 ${selectedVoice === v ? 'text-indigo-400 font-bold' : 'text-slate-300'}`}
                                                         >
                                                             {v}
                                                         </button>
                                                     ))}
                                                 </div>
                                             </div>
                                         )}
                                     </div>

                                     {/* Play Button */}
                                     <button 
                                         onClick={handlePlayAudio}
                                         disabled={isGeneratingAudio}
                                         className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                             isPlayingAudio 
                                                ? 'bg-red-900/20 text-red-400 border border-red-500/30 hover:bg-red-900/40' 
                                                : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                                         }`}
                                     >
                                         {isGeneratingAudio ? (
                                             <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                         ) : isPlayingAudio ? (
                                             <StopCircle className="w-3 h-3" />
                                         ) : (
                                             <Volume2 className="w-3 h-3" />
                                         )}
                                         <span className="hidden sm:inline">
                                            {isGeneratingAudio ? t.generatingAudio : (isPlayingAudio ? t.stopAudio : t.previewAudio)}
                                         </span>
                                     </button>
                                </div>
                             </div>

                             {/* Download Actions (Right) */}
                             <div className="flex items-center gap-2">
                                <div className="h-4 w-px bg-slate-800 mr-2"></div>

                                {/* Download Word Button */}
                                <button
                                    onClick={handleDownloadWord}
                                    disabled={isTranslating || isModifying}
                                    className="px-3 py-1.5 bg-blue-900/20 hover:bg-blue-800/40 text-blue-200 border border-blue-500/20 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <FileText className="w-3 h-3" />
                                    <span className="hidden sm:inline">{t.downloadWord}</span>
                                </button>

                                {/* Download Excel Button */}
                                <button
                                    onClick={handleDownloadExcel}
                                    disabled={isTranslating || isModifying}
                                    className="px-3 py-1.5 bg-emerald-900/20 hover:bg-emerald-800/40 text-emerald-200 border border-emerald-500/20 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <Table className="w-3 h-3" />
                                    <span className="hidden sm:inline">{t.downloadExcel}</span>
                                </button>

                                {/* Copy Button */}
                                <button 
                                    onClick={copyScript}
                                    disabled={isTranslating || isModifying}
                                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                    <span className="hidden sm:inline">{t.copyScript}</span>
                                </button>
                             </div>
                        </div>
                    </div>

                    {/* DIRECTOR'S SHOT LIST (Optimus Mode) */}
                    {(isTranslating || isModifying) ? (
                        <div className="p-12 text-center">
                            <div className="w-8 h-8 border-4 border-slate-700 border-t-indigo-500 rounded-full animate-spin mx-auto mb-4"></div>
                            <p className="text-slate-400 text-sm animate-pulse">
                                {isTranslating ? t.translating : 
                                (modificationType === "loop" ? t.applyingLoop : 
                                (modificationType === "hook" ? t.reforgingNarrative : t.modifying))}
                            </p>
                        </div>
                    ) : (
                        <>
                            {currentScript.editPoints && currentScript.editPoints.length > 0 && (
                                <div className="bg-slate-900/50 p-4 md:p-8 border-b border-slate-800">
                                    <h4 className="text-xs font-bold text-amber-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                                        <PlayCircle className="w-4 h-4" />
                                        Director's Shot List (EDL)
                                    </h4>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left border-collapse">
                                            <thead>
                                                <tr className="border-b border-slate-700 text-slate-500 text-xs uppercase tracking-wider">
                                                    <th className="py-3 px-4 w-32">{t.timecode}</th>
                                                    <th className="py-3 px-4 w-1/3">{t.visualInstruction}</th>
                                                    <th className="py-3 px-4">{t.audioVoiceover}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="text-sm text-slate-300">
                                                {currentScript.editPoints.map((point, idx) => (
                                                    <tr key={idx} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                                                        <td className="py-3 px-4 font-mono text-indigo-300 text-xs whitespace-nowrap">
                                                            {point.start} - {point.end}
                                                        </td>
                                                        <td className="py-3 px-4 text-amber-200/90 font-medium">
                                                            {point.visualCue}
                                                        </td>
                                                        <td className="py-3 px-4 text-white">
                                                            {point.spokenText}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Full Script Content (Fallback/Markdown) */}
                            {!optimusMode && (
                                <div className="p-8 md:p-12 overflow-x-auto">
                                    <pre className="whitespace-pre-wrap font-mono text-slate-300 text-base leading-relaxed max-w-4xl mx-auto">
                                        {currentScript.content}
                                    </pre>
                                </div>
                            )}

                            {/* Footer */}
                            <div className="bg-slate-950 p-4 text-center border-t border-slate-800 rounded-b-2xl">
                                <p className="text-xs text-slate-600 uppercase tracking-widest">{t.productionNotes}: {currentScript.tone}</p>
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
      </div>

    </div>
  );
};

export default AnalysisView;
