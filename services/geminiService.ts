import { GoogleGenAI, Type, Schema, Tool, Modality } from "@google/genai";
import { VideoAnalysis, AnalysisConfig, ShortIdea, ScriptResult, Language, ScriptModifiers, HumorStyle, LoopStyle, AlternateHook } from "../types";

const apiKey = process.env.API_KEY;

const ai = new GoogleGenAI({ apiKey: apiKey });

// Base schema for the AI response
const analysisSchemaProperties: any = {
  mainTopic: { type: Type.STRING, description: "The core subject of the video" },
  summary: { type: Type.STRING, description: "A concise summary of the content" },
  sentiment: { type: Type.STRING, description: "The overall mood or tone" },
  viralityScore: { type: Type.NUMBER, description: "A score from 1-100 on potential virality" },
  keyMoments: {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: "List of timestamps or scene descriptions that are most important"
  },
  shortIdeas: {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        hook: { type: Type.STRING, description: "The text overlay or opening line" },
        description: { type: Type.STRING, description: "Description of how to edit this short" },
        visualStyle: { type: Type.STRING, description: "Suggested editing style" },
        estimatedEngagement: { type: Type.STRING, description: "Why this works" },
        reasoning: { type: Type.STRING, description: "Why the AI selected this angle" }
      },
      required: ["title", "hook", "description", "visualStyle", "estimatedEngagement", "reasoning"]
    }
  },
  alternateHooks: {
      type: Type.ARRAY,
      description: "A variable list of ALL viable visual entry points found in the footage.",
      items: {
          type: Type.OBJECT,
          properties: {
              angle: { type: Type.STRING, description: "Format: 'Start with [Action/Object]' (e.g., 'Start with the Explosion', 'Start with the Silence')." },
              hookText: { type: Type.STRING, description: "The voiceover line that matches this visual start." },
              visualStart: { type: Type.STRING, description: "THE EXACT TIMESTAMP (HH:MM:SS) where this angle begins." },
              whyItWorks: { type: Type.STRING, description: "Explain why this specific entry point grabs attention for this specific video." }
          },
          required: ["angle", "hookText", "visualStart", "whyItWorks"]
      }
  },
  searchContext: { type: Type.STRING, description: "If web search was used, summarize the relevant trends found. If not, return 'N/A'." }
};

const analysisSchema: Schema = {
  type: Type.OBJECT,
  properties: analysisSchemaProperties,
  required: ["mainTopic", "summary", "sentiment", "viralityScore", "shortIdeas", "keyMoments", "alternateHooks"]
};

const getLanguageName = (code: string) => {
    switch (code) {
        case 'fr': return 'French';
        case 'es': return 'Spanish';
        case 'pt': return 'Portuguese';
        case 'ar': return 'Arabic';
        default: return 'English';
    }
};

// MEMORY CORE: OPTIMUS ADAPTIVE DIRECTOR ENGINE
// VERSION 5.3 - "REALITY & LOGIC" UPDATE
const OPTIMUS_STYLE_INSTRUCTIONS = `
    *** OPTIMUS ENGINE V5.3: THE LAW OF THE VISUAL PROMISE & REALITY ***
    
    You are an Elite Director and Screenwriter. Your goal is absolute narrative cohesion AND factual accuracy.
    
    === RULE 1: THE LAW OF THE VISUAL PROMISE ===
    - The HOOK is a CONTRACT. If the Hook shows "A", the story must resolve "A".
    - **NARRATIVE CIRCLE:** 
      1. Hook (The visual promise). 
      2. Context (What is happening NOW). 
      3. Return (The climax of that visual promise).
    
    === RULE 2: STRICT PACING (THE GOLDILOCKS ZONE) ===
    - **DO NOT WRITE A WILL.** Do not write a novel.
    - **DO NOT WRITE A HAIKU.** Do not be lazy.
    - **TARGET:** 130 to 150 Words. 
    - **DURATION:** 40 to 60 Seconds of spoken audio.
    - **SENTENCE STRUCTURE:** Short. Punchy. Rhythmic. No complex paragraphs.
    
    === RULE 3: VISUAL FORENSICS & ZERO HALLUCINATION ===
    - **IF YOU DO NOT SEE IT, DO NOT WRITE IT.**
    - **FORBIDDEN:** Do not invent family relationships (mother, father, baby, brother) unless explicitly obvious. If it's an iguana, it's an iguana, not "a mother fighting for her babies" unless you SEE the babies.
    - **FORBIDDEN:** Do not invent dialogue for people who are not speaking.
    - **LABELING:** Use [HOOK], [CONTEXT], [PAYOFF] tags.
    - **DESCRIPTION LANGUAGE:** Descriptions must be in ${getLanguageName('en')}. Spoken text in Target Language.
`;

export const analyzeVideoContent = async (
  file: File, 
  mimeType: string,
  config: AnalysisConfig,
  onStatusUpdate?: (status: string) => void
): Promise<VideoAnalysis> => {
  if (!apiKey) {
    throw new Error("API Key is missing");
  }

  try {
    const modelId = "gemini-3-pro-preview";

    // 1. Upload File (Handling Large Files)
    if (onStatusUpdate) onStatusUpdate("Securely uploading media to Gemini vault...");
    
    const finalMimeType = mimeType || file.type || "video/mp4";

    const uploadResult = await ai.files.upload({
      file: file,
      config: { 
        displayName: file.name,
        mimeType: finalMimeType
      }
    });

    const uploadedFile = uploadResult.file ?? (uploadResult as any);

    if (!uploadedFile || !uploadedFile.uri) {
        console.error("Upload Result:", uploadResult);
        throw new Error(`Media upload failed. The server returned an incomplete response.`);
    }

    let fileUri = uploadedFile.uri;
    let state = uploadedFile.state;
    let name = uploadedFile.name;

    // 2. Poll for processing
    let attempts = 0;
    while (state === "PROCESSING") {
      attempts++;
      if (attempts > 60) {
          throw new Error("Processing timed out. The file is too large or the service is busy.");
      }
      
      if (onStatusUpdate) onStatusUpdate(`Processing media structure... (Attempt ${attempts})`);
      
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const fileStatus = await ai.files.get({ name: name });
      
      const statusFile = fileStatus.file ?? (fileStatus as any);
      state = statusFile?.state;
      
      if (state === "FAILED") {
         throw new Error("Media processing failed on Gemini servers.");
      }
    }

    // 3. Configure the Request
    const tools: Tool[] = [];
    if (config.enableWebSearch) {
      tools.push({ googleSearch: {} });
    }

    const targetLanguage = getLanguageName(config.language);

    let systemPrompt = `You are an elite viral content strategist for ${config.targetPlatform}. Analyze this media file. IMPORTANT: You MUST provide the output in ${targetLanguage}.`;
    
    // STRICTER ANALYSIS INSTRUCTIONS
    systemPrompt += `
    CRITICAL INSTRUCTION: STICK TO THE VISUAL FACTS.
    - Do NOT hallucinate backstories. 
    - Do NOT assume relationships (mother/son, husband/wife) unless clear.
    - Describe ONLY what is on screen.
    `;

    if (config.enableDeepThinking) {
      systemPrompt += ` DEEP ANALYSIS MODE: Analyze the video frame-by-frame. Identify the FACTUAL narrative arch.`;
    } else {
      systemPrompt += ` FAST ANALYSIS MODE: Focus on high-level patterns and factual events.`;
    }

    if (config.enableWebSearch) {
      systemPrompt += ` WEB MODE: Use Google Search to find if this specific video is already a trend.`;
    }

    // 4. Generate Content
    if (onStatusUpdate) {
        if (config.enableDeepThinking) onStatusUpdate("Deep Thinking: Fact-checking narrative...");
        else if (config.enableWebSearch) onStatusUpdate("Scanning web for context...");
        else onStatusUpdate("Gemini 3 Pro is analyzing content...");
    }

    const thinkingBudget = config.enableDeepThinking ? 32768 : 2048;

    const response = await ai.models.generateContent({
      model: modelId,
      contents: {
        parts: [
          {
            fileData: {
              fileUri: fileUri,
              mimeType: finalMimeType
            }
          },
          {
            text: `
            ${systemPrompt}

            Task:
            1. Identify the core narrative. **BE ACCURATE.** Do not invent drama that isn't there.
            2. Generate 3 distinct viral short concepts based on **ACTUAL** events in the video.
            3. **UNIVERSAL HOOK DISCOVERY**:
               - SCAN THE ENTIRE VIDEO. Identify **ALL** viable visual entry points.
               - Format the Angle as "Start with [Specific Action/Visual]".
            4. ${config.enableWebSearch ? 'Use Google Search to validate.' : 'Assess virality based on content quality alone.'}
            
            Return the result in JSON format matching the schema. Ensure all string values are in ${targetLanguage}.`
          }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: analysisSchema,
        tools: tools,
        thinkingConfig: { thinkingBudget: thinkingBudget }
      }
    });

    const textResponse = response.text;
    if (!textResponse) {
      throw new Error("No response from Gemini");
    }

    const analysis: VideoAnalysis = JSON.parse(textResponse);
    
    // Store file references for the scripting phase so we don't analyze blindly
    analysis.fileUri = fileUri;
    analysis.mimeType = finalMimeType;

    if (config.enableWebSearch && response.candidates?.[0]?.groundingMetadata?.groundingChunks) {
      const chunks = response.candidates[0].groundingMetadata.groundingChunks;
      const links: Array<{ title: string; uri: string }> = [];
      
      chunks.forEach((chunk: any) => {
        if (chunk.web?.uri && chunk.web?.title) {
          links.push({ title: chunk.web.title, uri: chunk.web.uri });
        }
      });
      const uniqueLinks = Array.from(new Map(links.map(item => [item.uri, item])).values());
      if (uniqueLinks.length > 0) {
        analysis.marketIntel = {
          topic: analysis.mainTopic,
          searchQuery: "Viral trends for " + analysis.mainTopic,
          relevantLinks: uniqueLinks.slice(0, 5)
        };
      }
    }

    return analysis;

  } catch (error) {
    console.error("Gemini Analysis Failed:", error);
    throw error;
  }
};

export const generateScript = async (
    analysis: VideoAnalysis,
    selectedIdea: ShortIdea,
    optimusMode: boolean,
    language: string,
    modifiers?: ScriptModifiers
): Promise<ScriptResult> => {
    if (!apiKey) throw new Error("API Key is missing");

    const targetLanguage = getLanguageName(language);
    
    // Script generation schema
    const scriptSchema: Schema = {
        type: Type.OBJECT,
        properties: {
            title: { type: Type.STRING },
            tone: { type: Type.STRING },
            content: { type: Type.STRING, description: "The full script content in Markdown format." },
            editPoints: {
                type: Type.ARRAY,
                description: "The Director's Shot List. Precise SOURCE video extraction points.",
                items: {
                    type: Type.OBJECT,
                    properties: {
                         start: { type: Type.STRING, description: "START timestamp of the shot in the ORIGINAL video (HH:MM:SS)" },
                         end: { type: Type.STRING, description: "END timestamp of the shot in the ORIGINAL video (HH:MM:SS)" },
                         visualCue: { type: Type.STRING, description: "Visual Instruction. MUST START WITH [HOOK], [CONTEXT], [ACTION] or [PAYOFF]" },
                         spokenText: { type: Type.STRING, description: "The exact voiceover line corresponding to this clip." }
                    },
                    required: ["start", "end", "visualCue", "spokenText"]
                }
            }
        },
        required: ["title", "tone", "content", "editPoints"]
    };

    let prompt = `
        You are an expert video editor and scriptwriter.
        
        CONTEXT:
        Main Topic: "${analysis.mainTopic}".
        Concept: "${selectedIdea.title}".
        Hook Text: "${selectedIdea.hook}".
    `;

    if (optimusMode) {
        prompt += `
        ${OPTIMUS_STYLE_INSTRUCTIONS}
        
        IMPORTANT: Your output language for ALL content (Script, Visual Cues, Descriptions) is ${targetLanguage}.
        **EXCEPTION**: The tags [HOOK], [CONTEXT], [PAYOFF] must remain in English. The text FOLLOWING them must be in ${targetLanguage}.
        Example: "[HOOK] Gros plan sur le chat" (Correct for French).
        `;
    } else {
        prompt += `
        Style: Casual, authentic, and fast-paced suitable for social media.
        Output Language: ${targetLanguage}.
        **EXCEPTION**: The tags [HOOK], [CONTEXT], [PAYOFF] must remain in English inside visual cues.
        `;
    }
    
    // *** INJECT MODIFIERS (FILTERS) ***
    if (modifiers) {
        prompt += `\n*** CREATIVE OVERRIDES (MUST FOLLOW): ***`;
        
        if (modifiers.isLooping) {
            prompt += `
            \n- [PERFECT LOOP]: The script MUST be a perfect infinite loop. Ensure the last sentence connects to the first.`;
        }
        
        if (modifiers.isHumorous) {
            prompt += `
            \n- [HUMOR]: The tone must be funny, witty, ironic, or sarcastic. Make the viewer laugh.`;
        }
        
        if (modifiers.isEmotional) {
            prompt += `
            \n- [HIGH EMOTION]: Focus deeply on the emotional arc.`;
        }
        
        if (modifiers.useZoomSplits) {
            prompt += `
            \n- [ASSET MAXIMIZATION]: Use multiple zoom cuts to extend visual interest.`;
        }
    }

    // FINAL GUARDRAILS - APPENDED LAST TO OVERRIDE CREATIVITY
    prompt += `
        TASK:
        1. Write a complete viral script for this short video in ${targetLanguage}.
        2. ***PACING & LENGTH (STRICT)***: 
           - **TARGET: 130 to 150 Words.**
           - **DURATION: 40 to 60 Seconds.**
           - Do not write a 2 minute script. Do not write a 10 second script.
           - Normal, engaging pacing.
        3. ***CRITICAL***: Act as a DIRECTOR. Create a precise SHOT LIST (Edit Decision List).
           - Select the exact timestamp segments from the source video to match the script.
           - TIMECODES MUST BE FROM THE SOURCE VIDEO. JUMP AROUND to find the best visual match.
           - IMPORTANT: The 'visualCue' MUST START with a LABEL: [HOOK], [CONTEXT], [ACTION], or [PAYOFF].
           - Map each shot to the specific line of Audio/Voiceover.
           TIMESTAMPS MUST BE NUMERIC FORMAT (HH:MM:SS).
           
        *** VISUAL FORENSICS PROTOCOL (ZERO HALLUCINATION POLICY) ***
        - LOOK AT THE PIXELS. The video file is attached.
        - **FACT CHECKING:** Do not assume "Mother" or "Baby" relationships unless explicitly seen.
        - **HOOK INTEGRITY**: If the hook shows an event, the script must eventually explain/resolve that event.
    `;

    // Construct request content - Critical to include video file again for "Eyes"
    const parts: any[] = [{ text: prompt }];
    
    if (analysis.fileUri && analysis.mimeType) {
        parts.push({
            fileData: {
                fileUri: analysis.fileUri,
                mimeType: analysis.mimeType
            }
        });
    }

    // Use Gemini 3 Pro (Preview) for high quality creative writing and timestamp extraction
    const response = await ai.models.generateContent({
        model: "gemini-3-pro-preview",
        contents: { parts: parts },
        config: {
            responseMimeType: "application/json",
            responseSchema: scriptSchema,
            thinkingConfig: { thinkingBudget: 2048 }
        }
    });

    const text = response.text;
    if (!text) throw new Error("Failed to generate script");

    return JSON.parse(text) as ScriptResult;
};

// HOOK DOCTOR: Uses Gemini 3 Pro for INTELLIGENT RESTRUCTURING
export const regenerateScriptWithHook = async (
    currentScript: ScriptResult,
    newHook: AlternateHook,
    language: string,
    analysis: VideoAnalysis
): Promise<ScriptResult> => {
    if (!apiKey) throw new Error("API Key is missing");

    const targetLanguage = getLanguageName(language);

    // Schema is identical to script result
    const scriptSchema: Schema = {
        type: Type.OBJECT,
        properties: {
            title: { type: Type.STRING },
            tone: { type: Type.STRING },
            content: { type: Type.STRING },
            editPoints: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                         start: { type: Type.STRING },
                         end: { type: Type.STRING },
                         visualCue: { type: Type.STRING },
                         spokenText: { type: Type.STRING }
                    },
                    required: ["start", "end", "visualCue", "spokenText"]
                }
            }
        },
        required: ["title", "tone", "content", "editPoints"]
    };

    const prompt = `
        You are the Head of Narrative Design.
        
        TASK:
        The user has decided to change the VISUAL HOOK ANGLE of this video.
        You must rewrite the script to start with this NEW ANGLE.
        
        NEW VISUAL HOOK ANGLE: "${newHook.angle}"
        NEW STARTING TIMESTAMP: ${newHook.visualStart}
        WHY IT WORKS: ${newHook.whyItWorks}
        
        ${OPTIMUS_STYLE_INSTRUCTIONS}

        SPECIFIC INSTRUCTIONS FOR HOOK DOCTOR:
        1. **MANDATORY START**: The first clip in your 'editPoints' MUST start at or very near ${newHook.visualStart}.
        2. **THE VISUAL PROMISE**: Because the Hook changed, the "Narrative Circle" has shifted. 
           - The "Return/Climax" (Phase 3) must now correspond to this *new* specific visual threat or event shown in the new hook.
        3. **PACING**: Maintain the Goldilocks Standard (130-150 words). Normal pacing.
        4. **FACTUALITY**: Do not invent elements not seen in the pixels.
        
        OUTPUT LANGUAGE: ${targetLanguage}.
    `;

    const parts: any[] = [{ text: prompt }];

    // Attach the video again so Gemini 3 Pro can re-verify visuals for the new story angle
    if (analysis.fileUri && analysis.mimeType) {
        parts.push({
            fileData: {
                fileUri: analysis.fileUri,
                mimeType: analysis.mimeType
            }
        });
    }

    // CRITICAL: USING GEMINI 3 PRO (NOT FLASH) because this requires high intelligence to restructure the story.
    const response = await ai.models.generateContent({
        model: "gemini-3-pro-preview", 
        contents: { parts: parts },
        config: {
            responseMimeType: "application/json",
            responseSchema: scriptSchema,
            thinkingConfig: { thinkingBudget: 2048 } // Intelligent restructuring needs budget
        }
    });

    const text = response.text;
    if (!text) throw new Error("Failed to regenerate script with new hook");

    return JSON.parse(text) as ScriptResult;
};

export const translateScriptContent = async (
    script: ScriptResult,
    targetLanguageCode: Language
): Promise<ScriptResult> => {
    if (!apiKey) throw new Error("API Key is missing");

    const targetLanguage = getLanguageName(targetLanguageCode);

    const translationSchema: Schema = {
        type: Type.OBJECT,
        properties: {
            title: { type: Type.STRING },
            tone: { type: Type.STRING },
            content: { type: Type.STRING },
            editPoints: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                         start: { type: Type.STRING },
                         end: { type: Type.STRING },
                         visualCue: { type: Type.STRING },
                         spokenText: { type: Type.STRING }
                    },
                    required: ["start", "end", "visualCue", "spokenText"]
                }
            }
        },
        required: ["title", "tone", "content", "editPoints"]
    };

    const prompt = `
        You are a professional translator.
        Translate the following script content into ${targetLanguage}.
        
        RULES:
        1. Keep the JSON structure EXACTLY the same.
        2. Do NOT change any 'start' or 'end' timestamps. They must remain identical.
        3. Translate 'title', 'tone', 'content'.
        4. Inside 'editPoints':
           - Translate 'visualCue' content to ${targetLanguage}.
           - **IMPORTANT**: Do NOT translate the tags [HOOK], [CONTEXT], [PAYOFF]. Keep them exactly as is.
           - Translate 'spokenText' to ${targetLanguage}.
        5. Maintain the original tone and style.

        INPUT SCRIPT:
        ${JSON.stringify(script)}
    `;

    // OPTIMIZATION: Use Flash for translation? No, Translation requires high accuracy. 
    // Stick to 3-pro but lower budget.
    const response = await ai.models.generateContent({
        model: "gemini-3-pro-preview",
        contents: { parts: [{ text: prompt }] },
        config: {
            responseMimeType: "application/json",
            responseSchema: translationSchema,
            thinkingConfig: { thinkingBudget: 1024 } 
        }
    });

    const text = response.text;
    if (!text) throw new Error("Failed to translate script");

    return JSON.parse(text) as ScriptResult;
};

// MODIFICATION ENGINE: UPGRADED TO GEMINI 3 PRO FOR INTELLIGENCE
export const modifyScriptStyle = async (
    currentScript: ScriptResult,
    humorStyle: HumorStyle,
    language: string,
    analysis: VideoAnalysis
): Promise<ScriptResult> => {
    if (!apiKey) throw new Error("API Key is missing");

    const targetLanguage = getLanguageName(language);

    const modificationSchema: Schema = {
        type: Type.OBJECT,
        properties: {
            title: { type: Type.STRING },
            tone: { type: Type.STRING },
            content: { type: Type.STRING },
            editPoints: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                         start: { type: Type.STRING },
                         end: { type: Type.STRING },
                         visualCue: { type: Type.STRING },
                         spokenText: { type: Type.STRING }
                    },
                    required: ["start", "end", "visualCue", "spokenText"]
                }
            }
        },
        required: ["title", "tone", "content", "editPoints"]
    };

    let styleInstruction = "";
    switch (humorStyle) {
        case 'witty':
            styleInstruction = "Intelligent/Witty Humor. Do not change the meaning. Just make the phrasing cleverer. Add a 'wink' to the audience in the spoken text.";
            break;
        case 'sarcastic':
            styleInstruction = "Sarcastic/Dry Humor. Add a layer of irony or cynicism to the spoken text. Keep the visuals the same, but change the voiceover to be more deadpan.";
            break;
        case 'slapstick':
            styleInstruction = "Visual Humor. Keep the spoken text mostly the same, but look for opportunities in the 'visualCue' to describe the action in a funnier way (if the footage allows).";
            break;
        case 'relatable':
            styleInstruction = "Self-Deprecating. Tweak the spoken text to make the narrator sound unsure or awkward. Make it a 'fail' narrative.";
            break;
    }

    const prompt = `
        You are an expert Script Doctor for Viral Shorts.
        
        TASK:
        Polish the following script by adding a *subtle touch* of specific humor.
        STYLE: ${styleInstruction}
        
        CRITICAL RULES:
        1. **QUALITY OVER QUANTITY**: Do not make it longer. Target 130-150 words.
        2. **INTELLIGENCE**: The humor should be smart, appropriate for the visual context.
        3. **PRESERVE MEANING**: Do not change the core message or narrative arc.
        4. **PRESERVE TIMESTAMPS**: Do not change edit points unless necessary for a joke.
        5. OUTPUT LANGUAGE: ${targetLanguage}.
        6. PRESERVE TAGS: Keep [HOOK], [CONTEXT], [PAYOFF] tags invariant.
        
        INPUT SCRIPT:
        ${JSON.stringify(currentScript)}
    `;

    // Construct request content
    const parts: any[] = [{ text: prompt }];
    
    // UPGRADE: Using 'gemini-3-pro-preview' for intelligence.
    const response = await ai.models.generateContent({
        model: "gemini-3-pro-preview", 
        contents: { parts: parts },
        config: {
            responseMimeType: "application/json",
            responseSchema: modificationSchema,
            thinkingConfig: { thinkingBudget: 2048 } // Intelligent editing
        }
    });

    const text = response.text;
    if (!text) throw new Error("Failed to modify script");

    return JSON.parse(text) as ScriptResult;
}

// LOOP ENGINE: UPGRADED TO GEMINI 3 PRO FOR INTELLIGENCE
export const modifyScriptLoop = async (
    currentScript: ScriptResult,
    loopStyle: LoopStyle,
    language: string
): Promise<ScriptResult> => {
    if (!apiKey) throw new Error("API Key is missing");

    const targetLanguage = getLanguageName(language);

    const modificationSchema: Schema = {
        type: Type.OBJECT,
        properties: {
            title: { type: Type.STRING },
            tone: { type: Type.STRING },
            content: { type: Type.STRING },
            editPoints: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                         start: { type: Type.STRING },
                         end: { type: Type.STRING },
                         visualCue: { type: Type.STRING },
                         spokenText: { type: Type.STRING }
                    },
                    required: ["start", "end", "visualCue", "spokenText"]
                }
            }
        },
        required: ["title", "tone", "content", "editPoints"]
    };

    let loopInstruction = "";
    switch (loopStyle) {
        case 'sentence':
            loopInstruction = "Sentence Bridge Loop. Ensure the very last word of the script leads perfectly into the very first word of the script. It should be an unfinished sentence at the end that finishes at the start.";
            break;
        case 'visual':
            loopInstruction = "Seamless Visual Cut. Modify the visual cues so the last shot looks almost identical to the first shot (or is a logical reverse). The text should support this continuity.";
            break;
        case 'cyclic':
            loopInstruction = "The Cyclic Question. The script should end with a question or a statement that triggers the exact Hook found at the start of the script. It creates a conceptual circle.";
            break;
        case 'rhythm':
            loopInstruction = "Rhythmic Loop. Adjust the pacing and word count so the rhythm at the end accelerates into the rhythm of the start. High energy loop.";
            break;
    }

    const prompt = `
        You are an expert Video Editor specializing in Viral Shorts (TikTok/Reels).
        
        TASK:
        Refine the following script to create a PERFECT INFINITE LOOP.
        LOOP STRATEGY: ${loopInstruction}
        
        CRITICAL INSTRUCTIONS:
        1. **SHORT FORM LOGIC**: This is a Short. Target 130-150 words.
        2. **SMART LOOP**: The loop must be conceptually satisfying, not just a cheap trick.
        3. **NARRATIVE INTEGRITY**: Do not break the story arc. The middle must remain strong.
        4. **TIMESTAMP PRESERVATION**: Do not drift from the original visual timing unless absolutely necessary for the loop visual match.
        5. OUTPUT LANGUAGE: ${targetLanguage}.
        6. PRESERVE TAGS: Keep [HOOK], [CONTEXT], [PAYOFF] tags invariant.
        
        INPUT SCRIPT:
        ${JSON.stringify(currentScript)}
    `;

    // UPGRADE: Using 'gemini-3-pro-preview' for smart loops.
    const response = await ai.models.generateContent({
        model: "gemini-3-pro-preview", 
        contents: { parts: [{ text: prompt }] },
        config: {
            responseMimeType: "application/json",
            responseSchema: modificationSchema,
            thinkingConfig: { thinkingBudget: 2048 } // Intelligent thinking for complex loop logic
        }
    });

    const text = response.text;
    if (!text) throw new Error("Failed to create loop");

    return JSON.parse(text) as ScriptResult;
}

export const generateSpeech = async (
    text: string,
    voiceName: string,
    modelName: string = "gemini-2.5-flash-preview-tts"
): Promise<string> => {
    if (!apiKey) throw new Error("API Key is missing");

    console.log(`Generating speech with model: ${modelName} and voice: ${voiceName}`);

    // Fallback wrapper to handle 500 errors from experimental models
    const attemptGeneration = async (model: string): Promise<string> => {
        const response = await ai.models.generateContent({
            model: model,
            contents: { parts: [{ text: text }] },
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: voiceName }
                    }
                }
            }
        });

        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) {
            console.error("No audio data in response", response);
            throw new Error(`Failed to generate speech audio with ${model}`);
        }
        return base64Audio;
    };

    try {
        return await attemptGeneration(modelName);
    } catch (error: any) {
        console.warn(`Primary model ${modelName} failed:`, error);
        
        // AUTO-FALLBACK: If Pro model fails (500/404), switch to Flash
        if (modelName === 'gemini-2.5-pro-preview-tts') {
            console.log("Attempting fallback to gemini-2.5-flash-preview-tts");
            return await attemptGeneration("gemini-2.5-flash-preview-tts");
        }
        throw error;
    }
};