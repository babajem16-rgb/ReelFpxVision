import { GoogleGenAI, Type, Schema } from "@google/genai";
import { AnalysisResult, Character, Asset, Scene, SceneLogistics, ChatMessage } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const ANALYSIS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.OBJECT,
      properties: {
        characters: { type: Type.ARRAY, items: { type: Type.STRING } },
        props: { type: Type.ARRAY, items: { type: Type.STRING } },
        location: { type: Type.STRING },
        overallMood: { type: Type.STRING },
        timeOfDay: { type: Type.STRING },
      },
      required: ["characters", "props", "location", "overallMood", "timeOfDay"],
    },
    shots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          shotNumber: { type: Type.INTEGER },
          cameraAngle: { type: Type.STRING, description: "e.g., Low Angle, High Angle, Eye Level, Dutch Angle" },
          shotType: { type: Type.STRING, description: "e.g., Static, Handheld, Dolly, Crane, Drone" },
          framing: { type: Type.STRING, description: "e.g., ECU, CU, MS, WS, EWS, OTS" },
          action: { type: Type.STRING, description: "Brief description of action in shot" },
          lightingMood: { type: Type.STRING },
          sketchPrompt: { type: Type.STRING, description: "Detailed visual description for an artist to draw this frame. Include style notes." },
          estimatedDuration: { type: Type.INTEGER, description: "Estimated duration in seconds based on action/dialogue length." },
          lens: { type: Type.STRING, description: "Suggested camera lens (e.g. 16mm, 35mm, 50mm, 85mm, 200mm)" },
          complexity: { type: Type.STRING, enum: ["Easy", "Medium", "Hard"], description: "Production complexity rating" }
        },
        required: ["shotNumber", "cameraAngle", "shotType", "framing", "action", "lightingMood", "sketchPrompt", "estimatedDuration", "lens", "complexity"],
      },
    },
  },
  required: ["summary", "shots"],
};

// Robust error message extractor to handle various API error formats
const getErrorDetails = (error: any): string => {
    if (typeof error === 'string') return error.toLowerCase();
    
    let msg = error?.message || "";
    
    // Check for nested error object (Common in Google APIs)
    if (error?.error?.message) {
        msg += " " + error.error.message;
    }
    
    // If message is generic or missing, try stringify to catch codes
    if (!msg || msg === "[object Object]") {
        try {
            msg = JSON.stringify(error);
        } catch {}
    }
    
    return msg.toLowerCase();
};

const handleGeminiError = (error: any): never => {
  console.error("Gemini API Error:", error);
  const msg = getErrorDetails(error);
  
  // Specific checks for user-facing errors that should halt the app
  if (
    msg.includes('429') || 
    msg.includes('quota') || 
    msg.includes('resource has been exhausted')
  ) {
    throw new Error("All API Quotas Exceeded. Please try again later or use the placeholder mode.");
  }

  // If we reach here, it's a generic error after all fallbacks failed
  throw error;
};

// --- Multi-Strategy Fallback Logic ---
// Attempts every strategy in the list before failing or using placeholder
async function withModelFallback<T>(
  operationName: string,
  strategies: (() => Promise<T>)[],
  placeholderFn?: () => T
): Promise<T> {
  let lastError: any;

  for (const [index, strategy] of strategies.entries()) {
    try {
      if (index > 0) {
        console.warn(`[${operationName}] Switching to fallback strategy ${index + 1}/${strategies.length}...`);
      }
      return await strategy();
    } catch (error: any) {
      lastError = error;
      const msg = getErrorDetails(error);
      const status = error?.status || error?.error?.code;

      // Log the specific failure for debugging
      console.warn(`[${operationName}] Strategy ${index + 1} failed: ${msg}`);
    }
  }

  // If all strategies failed
  if (placeholderFn) {
      console.warn(`[${operationName}] All strategies failed. Using placeholder/mock data.`);
      return placeholderFn();
  }

  console.error(`[${operationName}] Fallback model also failed.`);
  throw lastError;
}

// Generate a placeholder image URL for UI continuity when AI fails
const getPlaceholderImage = (text: string, bgColor = "1e293b", textColor = "94a3b8") => {
    const encodedText = encodeURIComponent(text.length > 50 ? text.substring(0, 47) + "..." : text);
    // Using a reliable placeholder service
    return `https://placehold.co/1024x576/${bgColor}/${textColor}?text=${encodedText}&font=roboto`;
};

// Helper to clean JSON output from models that might wrap it in markdown
const cleanJson = (text: string): string => {
    let clean = text.replace(/```json/gi, '').replace(/```/g, '').trim();
    // Locate first { and last } to handle chatty intros
    const first = clean.indexOf('{');
    const last = clean.lastIndexOf('}');
    if (first !== -1 && last !== -1) {
        clean = clean.substring(first, last + 1);
    }
    return clean;
};

// Helper to generate SVG using text models (Gemini 1.5/2.0) as a deep fallback for images
const generateFallbackSvg = async (model: string, description: string, aspectRatio: string): Promise<string> => {
    // Determine dimensions based on aspect ratio
    let width = 1024;
    let height = 576; // 16:9
    if (aspectRatio === '3:4') { width = 768; height = 1024; }
    else if (aspectRatio === '4:3') { width = 1024; height = 768; }
    else if (aspectRatio === '1:1') { width = 1024; height = 1024; }

    const svgPrompt = `
      You are a technical artist. Generate a Scalable Vector Graphic (SVG) code to visually represent: 
      "${description}"
      
      Requirements:
      - Dimensions: ${width}x${height} (ViewBox="0 0 ${width} ${height}")
      - Style: Cinematic storyboard sketch, monochrome line art, minimalist, high contrast. 
      - Color: Black strokes on white/transparent background, or grayscale.
      - OUTPUT: Return ONLY the raw <svg>...</svg> code string. Do NOT use markdown code blocks.
    `;

    const response = await ai.models.generateContent({
        model: model,
        contents: svgPrompt,
        config: { responseMimeType: "text/plain" }
    });

    let text = response.text || "";
    
    // Clean markdown if present
    text = text.replace(/```xml/gi, '').replace(/```svg/gi, '').replace(/```/g, '').trim();
    
    const start = text.indexOf('<svg');
    const end = text.lastIndexOf('</svg>');
    if (start === -1 || end === -1) throw new Error("Invalid SVG");

    const svgData = text.substring(start, end + 6);
    
    // Encode SVG to Data URI (handling unicode characters safely)
    const base64 = btoa(unescape(encodeURIComponent(svgData)));
    return `data:image/svg+xml;base64,${base64}`;
};

// --- Script Analysis Service ---
export const analyzeScript = async (scriptText: string): Promise<AnalysisResult> => {
  const systemInstruction = "You are a world-class Cinematographer. Translate text into visual language.";
  const prompt = `
    Analyze the following movie script content.
    
    Instructions:
    1. Break down the script into practical shots.
    2. Estimate the duration of each shot (1 sec per line of action, 3 sec per line of dialogue).
    3. Suggest an appropriate camera lens (e.g. 35mm for wides, 85mm for closeups).
    4. Rate the COMPLEXITY of each shot:
       - 'Easy': Static tripod shots, simple dialogue.
       - 'Medium': Basic dolly, simple lighting changes.
       - 'Hard': Stunts, VFX, Drone, Complex blocking, Crane.
    5. 'sketchPrompt' MUST BE IN ENGLISH using Character Names.
    
    Script:
    """
    ${scriptText}
    """
  `;

  const requestConfig = {
    responseMimeType: "application/json",
    responseSchema: ANALYSIS_SCHEMA,
    systemInstruction,
  };

  const callModel = async (modelName: string) => {
    const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: requestConfig,
    });
    return response.text;
  };

  const strategies = [
      async () => callModel("gemini-3-flash-preview"),
      async () => callModel("gemini-flash-lite-latest"),
      async () => callModel("gemini-2.5-flash"),
      async () => callModel("gemini-2.0-flash-exp"),
      async () => callModel("gemini-1.5-flash"),
      async () => callModel("gemini-1.5-pro"),
  ];

  try {
    const text = await withModelFallback("analyzeScript", strategies);
    
    if (!text) throw new Error("No response from AI");
    
    const cleanText = cleanJson(text);
    const data = JSON.parse(cleanText);
    
    const shots = Array.isArray(data.shots) ? data.shots : [];
    const summary = data.summary || {};

    return {
      summary: {
        location: summary.location || "Unknown Location",
        timeOfDay: summary.timeOfDay || "Unknown Time",
        overallMood: summary.overallMood || "Neutral",
        characters: Array.isArray(summary.characters) ? summary.characters : [],
        props: Array.isArray(summary.props) ? summary.props : [],
      },
      shots: shots.map((shot: any, index: number) => ({ 
        ...shot, 
        id: index + 1,
        estimatedDuration: shot.estimatedDuration || 5,
        lens: shot.lens || "35mm",
        shotNumber: shot.shotNumber || index + 1,
        cameraAngle: shot.cameraAngle || "Standard",
        shotType: shot.shotType || "Standard",
        framing: shot.framing || "Medium Shot",
        action: shot.action || "No action specified",
        lightingMood: shot.lightingMood || "Natural",
        sketchPrompt: shot.sketchPrompt || "A cinematic shot",
        complexity: shot.complexity || "Medium"
      }))
    };

  } catch (error) {
    handleGeminiError(error);
  }
};

// --- Storyboard Image Generation ---
export const generateStoryboardImage = async (
  prompt: string, 
  style: string = "Cinematic Noir",
  characters: Character[] = [],
  assets: Asset[] = []
): Promise<string> => {
  let stylePrompt = "";
  switch (style) {
      case "Realistic": stylePrompt = "Photorealistic movie still, 4k, highly detailed, cinematic lighting."; break;
      case "Anime": stylePrompt = "Anime style, high quality animation cell, vibrant colors."; break;
      case "Sketch": stylePrompt = "Rough pencil sketch storyboard, black and white."; break;
      case "Watercolor": stylePrompt = "Watercolor concept art, artistic, flowing colors."; break;
      default: stylePrompt = "Cinematic black and white storyboard sketch, noir atmosphere."; break;
  }

  const parts: any[] = [];
  const promptLower = prompt.toLowerCase();
  let visualReferencesInstruction = "";
  let refCounter = 1;

  characters.forEach((char) => {
    const nameParts = char.character_name.toLowerCase().split(/\s+/);
    if (promptLower.includes(char.character_name.toLowerCase()) || nameParts.some(p => p.length >= 2 && promptLower.includes(p))) {
      const base64Data = char.sketch_image.split(',')[1] || char.sketch_image;
      parts.push({ inlineData: { data: base64Data, mimeType: "image/png" } });
      visualReferencesInstruction += `\n- Reference Image ${refCounter}: Character "${char.character_name}".`;
      refCounter++;
    }
  });

  assets.forEach((asset) => {
    const nameParts = asset.name.toLowerCase().split(/\s+/);
    if (promptLower.includes(asset.name.toLowerCase()) || nameParts.some(p => p.length >= 3 && promptLower.includes(p))) {
      const base64Data = asset.sketch_image.split(',')[1] || asset.sketch_image;
      parts.push({ inlineData: { data: base64Data, mimeType: "image/png" } });
      visualReferencesInstruction += `\n- Reference Image ${refCounter}: Asset "${asset.name}".`;
      refCounter++;
    }
  });

  const finalPrompt = `
    Create a storyboard image.
    Style: ${stylePrompt}
    Scene Description: ${prompt}
    ${visualReferencesInstruction}
    If references provided, maintain consistency.
  `;
  parts.push({ text: finalPrompt });

  const extractGeminiImage = (response: any) => {
    const imagePart = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
    if (imagePart?.inlineData?.data) {
      return `data:${imagePart.inlineData.mimeType || 'image/png'};base64,${imagePart.inlineData.data}`;
    }
    throw new Error("No image generated by Gemini");
  };

  const strategies = [
      async () => {
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash-image",
          contents: { parts },
        });
        return extractGeminiImage(response);
      },
      async () => {
        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-image-preview',
            contents: { parts },
        });
        return extractGeminiImage(response);
      },
      async () => {
         const response = await ai.models.generateImages({
            model: 'imagen-3.0-generate-001',
            prompt: finalPrompt,
            config: {
                numberOfImages: 1,
                outputMimeType: 'image/jpeg',
                aspectRatio: '16:9',
            },
        });
        const base64 = response.generatedImages?.[0]?.image?.imageBytes;
        if (base64) return `data:image/jpeg;base64,${base64}`;
        throw new Error("No image generated by Imagen");
      },
      async () => generateFallbackSvg("gemini-2.0-flash-exp", prompt, '16:9'),
      async () => generateFallbackSvg("gemini-1.5-pro", prompt, '16:9'),
      async () => generateFallbackSvg("gemini-1.5-flash", prompt, '16:9'),
  ];

  try {
    return await withModelFallback(
        "generateStoryboardImage", 
        strategies, 
        () => getPlaceholderImage(prompt)
    );
  } catch (error) {
    handleGeminiError(error);
  }
};

// --- Character & Asset Generation (Omitted for brevity, unchanged) ---
export const generateCharacterSketch = async (name: string, referenceImageBase64: string | null, traits: string, style: string): Promise<string> => {
    const parts: any[] = [];
    if (referenceImageBase64) {
        const base64Data = referenceImageBase64.split(',')[1] || referenceImageBase64;
        parts.push({ inlineData: { data: base64Data, mimeType: "image/png" } });
    }
    const promptText = `Character sketch for "${name}". Traits: ${traits}. Style: ${style}. Simple background.`;
    parts.push({ text: promptText });
    
    // Quick fallback implementation wrapper
    try {
        const response = await ai.models.generateContent({
             model: "gemini-2.5-flash-image",
             contents: { parts },
        });
        const imagePart = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
        if (imagePart?.inlineData?.data) {
             return `data:${imagePart.inlineData.mimeType || 'image/png'};base64,${imagePart.inlineData.data}`;
        }
    } catch {}
    
    return generateFallbackSvg("gemini-1.5-flash", promptText, '3:4');
};

export const generateAssetSketch = async (name: string, type: string, referenceImageBase64: string | null, description: string, style: string): Promise<string> => {
    const parts: any[] = [];
    if (referenceImageBase64) {
        const base64Data = referenceImageBase64.split(',')[1] || referenceImageBase64;
        parts.push({ inlineData: { data: base64Data, mimeType: "image/png" } });
    }
    const promptText = `Concept art for ${type} named "${name}". Description: ${description}. Style: ${style}.`;
    parts.push({ text: promptText });
    
    try {
        const response = await ai.models.generateContent({
             model: "gemini-2.5-flash-image",
             contents: { parts },
        });
        const imagePart = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
        if (imagePart?.inlineData?.data) {
             return `data:${imagePart.inlineData.mimeType || 'image/png'};base64,${imagePart.inlineData.data}`;
        }
    } catch {}
    
    return generateFallbackSvg("gemini-1.5-flash", promptText, '4:3');
};

// --- Planning & Logistics Service ---

export const generateSceneLogistics = async (
  scene: Scene,
  location: string,
  date: string
): Promise<SceneLogistics> => {
  
  // Create a comprehensive summary of the shot list for the model
  const shotDetails = scene.shots.map(s => 
    `Shot ${s.shotNumber}: ${s.shotType}, ${s.cameraAngle}, ${s.action} (Estimated Duration: ${s.estimatedDuration}s, Complexity: ${s.complexity || 'Unknown'})`
  ).join('\n');

  // Calculate raw duration from shots to give the model a hint
  const rawTotalSeconds = scene.shots.reduce((acc, s) => acc + (s.estimatedDuration || 0), 0);
  const rawTotalMinutes = Math.ceil(rawTotalSeconds / 60);

  const prompt = `
    You are an expert Film Line Producer and First Assistant Director.
    Create a detailed, realistic shooting plan for the following scene.

    CONTEXT:
    - User Planned Location: "${location}"
    - Shooting Date: "${date}"
    - Scene Summary: ${JSON.stringify(scene.summary)}
    - Total Script Runtime: ~${rawTotalMinutes} minutes
    - Shot List (analyze for equipment needs):
    ${shotDetails}

    TASK:
    1. Weather: Provide a REALISTIC weather forecast for ${location} in that season/month.
    2. Equipment: LIST SPECIFIC EQUIPMENT. Do NOT say "standard kit". Look at the shots.
    3. Crew: List essential crew.
    4. Schedule: Create a timeline (Call time to Wrap).
    5. AI Time Engine:
       - Calculate 'setupMinutes': Total minutes spent lighting, blocking, and rehearsing (NON-ROLLING time).
       - Calculate 'shootMinutes': Total minutes spent actually rolling the camera and resetting for takes.
       - 'totalTimeEstimate': Sum of both in text form (e.g. "5 hours").
       - Note: A complex scene usually has 70% setup / 30% shooting ratio.
    6. Permits/Safety/Transport/Catering: Provide brief but specific advice.

    Output JSON Format:
    {
      "weather": { "condition": "...", "temperature": "...", "wind": "...", "sunrise": "...", "sunset": "...", "advice": "..." },
      "equipment": ["...", "..."],
      "crew": ["...", "..."],
      "totalTimeEstimate": "...",
      "setupMinutes": 120,
      "shootMinutes": 60,
      "schedule": [ { "time": "...", "activity": "...", "duration": "...", "notes": "..." } ],
      "permits": "Detailed info...",
      "safety": "Detailed info...",
      "transportation": "Detailed info...",
      "catering": "Detailed info..."
    }
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          weather: {
            type: Type.OBJECT,
            properties: {
              condition: { type: Type.STRING },
              temperature: { type: Type.STRING },
              wind: { type: Type.STRING },
              sunrise: { type: Type.STRING },
              sunset: { type: Type.STRING },
              advice: { type: Type.STRING },
            },
             required: ["condition", "temperature", "advice"]
          },
          equipment: { type: Type.ARRAY, items: { type: Type.STRING } },
          crew: { type: Type.ARRAY, items: { type: Type.STRING } },
          totalTimeEstimate: { type: Type.STRING },
          setupMinutes: { type: Type.INTEGER },
          shootMinutes: { type: Type.INTEGER },
          schedule: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time: { type: Type.STRING },
                activity: { type: Type.STRING },
                duration: { type: Type.STRING },
                notes: { type: Type.STRING },
              }
            }
          },
          permits: { type: Type.STRING },
          safety: { type: Type.STRING },
          transportation: { type: Type.STRING },
          catering: { type: Type.STRING }
        }
      }
    }
  });

  const text = cleanJson(response.text || "{}");
  const data = JSON.parse(text);
  
  // Fallback logic for estimates if AI fails to return proper values
  let setupMin = data.setupMinutes || 0;
  let shootMin = data.shootMinutes || 0;
  
  if (setupMin === 0 && shootMin === 0) {
      setupMin = Math.max(120, rawTotalMinutes * 10); // Heuristic
      shootMin = Math.max(60, rawTotalMinutes * 5);
  }
  
  let finalTimeEstimate = data.totalTimeEstimate;
  if (!finalTimeEstimate || finalTimeEstimate === "N/A" || finalTimeEstimate === "0") {
      const totalHours = Math.ceil((setupMin + shootMin) / 60);
      finalTimeEstimate = `${totalHours} hours`;
  }
  
  let finalCrew = Array.isArray(data.crew) && data.crew.length > 0 ? data.crew : ["Director", "Cinematographer", "Sound Recordist", "Production Assistant"];

  return {
    location,
    date,
    lastUpdated: new Date().toISOString(),
    weather: data.weather || { condition: "Unknown", temperature: "N/A", wind: "N/A", sunrise: "N/A", sunset: "N/A", advice: "N/A" },
    equipment: Array.isArray(data.equipment) ? data.equipment : ["Camera Package", "Tripod", "Basic Lighting Kit", "Audio Recorder"],
    crew: finalCrew,
    totalTimeEstimate: finalTimeEstimate,
    setupMinutes: setupMin,
    shootMinutes: shootMin,
    schedule: Array.isArray(data.schedule) ? data.schedule : [],
    permits: data.permits || "Check local regulations.",
    safety: data.safety || "Standard set safety protocols apply.",
    transportation: data.transportation || "Standard crew transport.",
    catering: data.catering || "Craft services required.",
    chatHistory: [] 
  };
};

export const sendPlanningChatMessage = async (
    chatHistory: ChatMessage[],
    sceneLogistics: SceneLogistics,
    userMessage: string
): Promise<string> => {
    
    // Construct context from logistics plan
    const context = `
        Current Plan:
        Location: ${sceneLogistics.location}
        Date: ${sceneLogistics.date}
        Crew: ${sceneLogistics.crew.join(', ')}
        Schedule: ${JSON.stringify(sceneLogistics.schedule)}
        Safety: ${sceneLogistics.safety}
    `;

    // Construct conversation history for the prompt
    const historyText = chatHistory.map(msg => `${msg.role === 'user' ? 'Filmmaker' : 'Assistant Director'}: ${msg.text}`).join('\n');

    const prompt = `
        You are an expert First Assistant Director (1st AD) helping a filmmaker plan a shoot.
        
        CONTEXT:
        ${context}

        CONVERSATION HISTORY:
        ${historyText}
        Filmmaker: ${userMessage}

        INSTRUCTIONS:
        1. Answer the filmmaker's question or respond to their statement.
        2. Be proactive: Ask clarifying questions about logistics (e.g., "Have you cast the 2 actors yet?", "Do we have a permit for the drone?", "Is catering sorted for 12pm?").
        3. If the user suggests a solution (e.g. "I play both roles"), offer technical advice (e.g. "Great, we'll need a split-screen setup and a body double for over-the-shoulder shots. Shall I add extra time for costume changes?").
        4. Keep responses concise, professional, and helpful.
        5. Respond as "Assistant Director".
    `;

    const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt
    });

    return response.text || "I'm having trouble processing that. Can you repeat?";
};

export const generateInitialPlanningMessage = async (logistics: SceneLogistics, sceneSummary: any): Promise<string> => {
    const prompt = `
        You are a 1st AD. A new shooting plan has just been generated.
        
        Plan Summary:
        Location: ${logistics.location}
        Date: ${logistics.date}
        Characters: ${sceneSummary.characters.join(', ')}
        Crew Count: ${logistics.crew.length}
        Total Hours: ${logistics.totalTimeEstimate}
        
        Generate a friendly opening message to the Director (User).
        1. Acknowledge the location/date.
        2. Point out a potential logistical challenge based on the data (e.g. "We have 3 actors but no makeup artist listed", or "Prizren is busy on weekends").
        3. Ask a specific question to start the planning conversation.
    `;

    const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt
    });

    return response.text || "Plan generated. What would you like to discuss first?";
};