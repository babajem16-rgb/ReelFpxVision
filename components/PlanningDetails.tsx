import React, { useState, useEffect, useRef } from 'react';
import { Scene, SceneLogistics, ChatMessage } from '../types';
import { generateSceneLogistics, sendPlanningChatMessage, generateInitialPlanningMessage } from '../services/gemini';
import { Calendar, MapPin, Loader2, Thermometer, Wind, Sun, Clock, HardHat, Camera, User, ClipboardList, CheckCircle2, Moon, Send, Bot, UserCircle, ShieldAlert, Utensils, Truck, FileText, Sparkles, Wand2, AlertTriangle, Hourglass, MessageSquare, ArrowRight } from 'lucide-react';

interface PlanningDetailsProps {
  scene: Scene;
  onUpdateLogistics: (logistics: SceneLogistics) => void;
}

const QUICK_ACTIONS = [
    "Scheduling conflicts?",
    "Permits needed?",
    "Risk assessment",
    "Crew list?",
    "Equipment check"
];

export const PlanningDetails: React.FC<PlanningDetailsProps> = ({ scene, onUpdateLogistics }) => {
  const [location, setLocation] = useState(scene.logistics?.location || '');
  const [date, setDate] = useState(scene.logistics?.date || '');
  const [isLoading, setIsLoading] = useState(false);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [chatInput, setChatInput] = useState('');
  
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  
  // Use local state for immediate feedback, but persist to scene via prop
  const logistics = scene.logistics;

  // Scroll to bottom of chat
  useEffect(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logistics?.chatHistory, isChatLoading]);

  const handleGeneratePlan = async () => {
    if (!location || !date) {
        alert("Please enter both a location and a date.");
        return;
    }

    setIsLoading(true);
    try {
      // 1. Generate the core logistics
      const result = await generateSceneLogistics(scene, location, date);
      
      // 2. Generate an initial proactive message from the AI
      const initialMessageText = await generateInitialPlanningMessage(result, scene.summary);
      
      const initialMessage: ChatMessage = {
          id: Date.now().toString(),
          role: 'model',
          text: initialMessageText,
          timestamp: new Date().toISOString()
      };
      
      const resultWithChat = {
          ...result,
          chatHistory: [initialMessage]
      };

      onUpdateLogistics(resultWithChat);
    } catch (error: any) {
      alert(error.message || "Failed to generate plan");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!chatInput.trim() || !logistics) return;

      const userMsg: ChatMessage = {
          id: Date.now().toString(),
          role: 'user',
          text: chatInput,
          timestamp: new Date().toISOString()
      };

      // Optimistic update
      const updatedHistory = [...(logistics.chatHistory || []), userMsg];
      onUpdateLogistics({ ...logistics, chatHistory: updatedHistory });
      setChatInput('');
      setIsChatLoading(true);

      try {
          const aiResponseText = await sendPlanningChatMessage(updatedHistory, logistics, userMsg.text);
          
          const aiMsg: ChatMessage = {
              id: (Date.now() + 1).toString(),
              role: 'model',
              text: aiResponseText,
              timestamp: new Date().toISOString()
          };

          onUpdateLogistics({ ...logistics, chatHistory: [...updatedHistory, aiMsg] });
      } catch (error) {
          console.error("Chat error", error);
      } finally {
          setIsChatLoading(false);
      }
  };
  
  const handleQuickAction = (action: string) => {
      setChatInput(action);
      inputRef.current?.focus();
  };
  
  // Calculations
  const calculateDaysLeft = (targetDate: string) => {
      const target = new Date(targetDate);
      const today = new Date();
      target.setHours(0,0,0,0);
      today.setHours(0,0,0,0);
      const diffTime = target.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays;
  };

  const daysLeft = date ? calculateDaysLeft(date) : null;
  const isOverloaded = logistics && ((logistics.setupMinutes || 0) + (logistics.shootMinutes || 0)) > 600; // > 10 hours

  // Complexity Badge Component
  const ComplexityBadge = ({ level }: { level?: string }) => {
      let color = "bg-gray-700 text-gray-300";
      if (level === 'Easy') color = "bg-green-900/50 text-green-400 border-green-800";
      if (level === 'Medium') color = "bg-yellow-900/50 text-yellow-400 border-yellow-800";
      if (level === 'Hard') color = "bg-red-900/50 text-red-400 border-red-800";
      
      return (
          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${color}`}>
              {level || 'Unknown'}
          </span>
      );
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto animate-fade-in p-2">
      
      {/* Input Section */}
      <div className="bg-cine-800 border border-cine-700 rounded-xl p-6 mb-8 shadow-xl">
          <div className="flex flex-col md:flex-row items-end gap-4">
              <div className="flex-grow w-full">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">
                      <MapPin className="w-3 h-3 inline mr-1" /> Shooting Location
                  </label>
                  <input 
                      type="text" 
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Prizren, Kosovo (Shadervan Square)"
                      className="w-full bg-cine-900 border border-cine-600 rounded-lg p-3 text-white focus:ring-2 focus:ring-cine-accent outline-none font-medium"
                  />
              </div>
              <div className="w-full md:w-64">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">
                      <Calendar className="w-3 h-3 inline mr-1" /> Shooting Date
                  </label>
                  <input 
                      type="date" 
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full bg-cine-900 border border-cine-600 rounded-lg p-3 text-white focus:ring-2 focus:ring-cine-accent outline-none font-medium"
                  />
              </div>
              <button 
                  onClick={handleGeneratePlan}
                  disabled={isLoading || !location || !date}
                  className="w-full md:w-auto px-8 py-3 bg-cine-accent hover:bg-yellow-400 text-cine-900 font-bold rounded-lg flex items-center justify-center gap-2 transition-all shadow-lg hover:shadow-amber-500/20 disabled:opacity-50 disabled:cursor-not-allowed h-[50px]"
              >
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ClipboardList className="w-5 h-5" />}
                  {isLoading ? "Generating..." : (logistics ? "Regenerate" : "Generate Plan")}
              </button>
          </div>
          
          {daysLeft !== null && !isLoading && (
              <div className="mt-4 pt-4 border-t border-cine-700 flex items-center justify-between animate-fade-in">
                  <div className="flex items-center gap-2 text-sm text-gray-300">
                      <Hourglass className={`w-4 h-4 ${daysLeft < 3 ? 'text-red-400' : 'text-cine-accent'}`} />
                      <span>
                        {daysLeft < 0 ? `Shooting date was ${Math.abs(daysLeft)} days ago.` : 
                         daysLeft === 0 ? "Shooting is TODAY!" : 
                         `${daysLeft} days until production.`}
                      </span>
                  </div>
                  {logistics && isOverloaded && (
                       <div className="flex items-center gap-2 px-3 py-1 bg-red-900/30 border border-red-800 rounded text-red-400 text-xs font-bold animate-pulse">
                           <AlertTriangle className="w-3 h-3" /> Day Overloaded ({logistics.totalTimeEstimate})
                       </div>
                  )}
              </div>
          )}
      </div>

      {logistics ? (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 h-[calc(100vh-320px)] min-h-[600px]">
              
              {/* LEFT COLUMN: The Plan Details (Wider) */}
              <div className="xl:col-span-3 space-y-6 overflow-y-auto pr-2 custom-scrollbar pb-20">
                  
                  {/* AI TIME ENGINE - Enhanced Visibility */}
                  <div className={`p-8 rounded-xl border relative overflow-hidden shadow-lg ${isOverloaded ? 'bg-gradient-to-r from-red-950/40 to-cine-800 border-red-900/50' : 'bg-gradient-to-r from-cine-800 to-cine-800/80 border-cine-700'}`}>
                       <div className="flex items-center justify-between mb-8 relative z-10">
                            <h3 className="text-xl font-bold text-white flex items-center gap-3">
                                <div className="p-2 bg-cine-900 rounded-lg border border-cine-700">
                                    <Wand2 className="w-6 h-6 text-purple-400" />
                                </div>
                                AI Time Engine™
                            </h3>
                            <div className="text-right">
                                <div className="text-3xl font-bold text-white tracking-tight">
                                    {(logistics.totalTimeEstimate || "0h").replace(/hours?|mins?/g, 'h')}
                                </div>
                                <div className="text-xs text-gray-400 uppercase tracking-widest font-semibold mt-1">Total Estimated Day</div>
                            </div>
                       </div>
                       
                       <div className="relative z-10">
                           {/* Main Progress Bar */}
                           <div className="h-8 w-full bg-cine-950 rounded-full overflow-hidden flex shadow-inner border border-cine-900/50 relative">
                                <div 
                                    className="h-full bg-blue-600 relative group transition-all duration-1000 flex items-center justify-center" 
                                    style={{ width: `${(logistics.setupMinutes || 0) / ((logistics.setupMinutes || 0) + (logistics.shootMinutes || 1)) * 100}%` }} 
                                >
                                    {((logistics.setupMinutes || 0) / ((logistics.setupMinutes || 0) + (logistics.shootMinutes || 1)) * 100) > 15 && (
                                        <span className="text-[10px] font-bold text-blue-100 uppercase tracking-wider drop-shadow-md">Setup</span>
                                    )}
                                </div>
                                <div 
                                    className="h-full bg-green-500 relative group transition-all duration-1000 flex items-center justify-center" 
                                    style={{ width: `${(logistics.shootMinutes || 0) / ((logistics.setupMinutes || 0) + (logistics.shootMinutes || 1)) * 100}%` }} 
                                >
                                    {((logistics.shootMinutes || 0) / ((logistics.setupMinutes || 0) + (logistics.shootMinutes || 1)) * 100) > 15 && (
                                        <span className="text-[10px] font-bold text-green-900 uppercase tracking-wider drop-shadow-md">Shooting</span>
                                    )}
                                </div>
                           </div>

                           {/* Legend / Details */}
                           <div className="mt-4 flex flex-wrap items-center justify-between gap-4 bg-cine-900/30 p-4 rounded-lg border border-white/5">
                                <div className="flex items-center gap-6">
                                    <div className="flex items-center gap-3">
                                        <div className="w-3 h-3 bg-blue-600 rounded-full shadow-lg shadow-blue-900/50"></div>
                                        <div>
                                            <span className="block text-xl font-bold text-white leading-none">{(logistics.setupMinutes || 0) / 60}h</span>
                                            <span className="text-[10px] text-gray-400 uppercase font-semibold">Setup & Lighting</span>
                                        </div>
                                    </div>
                                    <div className="w-px h-8 bg-white/10"></div>
                                    <div className="flex items-center gap-3">
                                        <div className="w-3 h-3 bg-green-500 rounded-full shadow-lg shadow-green-900/50"></div>
                                        <div>
                                            <span className="block text-xl font-bold text-white leading-none">{(logistics.shootMinutes || 0) / 60}h</span>
                                            <span className="text-[10px] text-gray-400 uppercase font-semibold">Active Shooting</span>
                                        </div>
                                    </div>
                                </div>

                                {isOverloaded && (
                                   <div className="flex items-center gap-2 text-red-400 bg-red-950/50 px-3 py-1.5 rounded-lg border border-red-900/50">
                                       <AlertTriangle className="w-4 h-4" />
                                       <span className="text-xs font-bold">Schedule Exceeds 10 Hours</span>
                                   </div>
                               )}
                           </div>
                       </div>
                  </div>

                  {/* Weather & Schedule Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* Weather Card */}
                      <div className="bg-gradient-to-br from-blue-900/40 to-cine-800 border border-blue-500/20 rounded-xl p-6 relative overflow-hidden flex flex-col justify-between min-h-[220px]">
                          <div className="absolute top-0 right-0 p-4 opacity-10">
                              <Sun className="w-32 h-32 text-blue-200" />
                          </div>
                          <div>
                            <h3 className="text-blue-100 font-bold mb-6 flex items-center gap-2">
                                <Sun className="w-5 h-5 text-blue-400" /> Weather Conditions
                            </h3>
                            <div className="flex items-baseline gap-3 mb-2">
                                <span className="text-5xl font-bold text-white tracking-tighter">{logistics.weather?.temperature || 'N/A'}</span>
                                <span className="text-blue-200 text-lg font-medium">{logistics.weather?.condition || 'N/A'}</span>
                            </div>
                            <div className="flex gap-4 text-sm text-gray-300 mb-6">
                                 <div className="flex items-center gap-1.5"><Wind className="w-4 h-4 text-gray-400" /> {logistics.weather?.wind || 'N/A'}</div>
                                 <div className="flex items-center gap-1.5"><Sun className="w-4 h-4 text-amber-400" /> {logistics.weather?.sunrise || 'N/A'}</div>
                            </div>
                          </div>
                          <div className="bg-blue-950/50 rounded-lg p-3 border border-blue-500/10 text-xs text-blue-200 italic flex gap-2 items-start">
                             <Sparkles className="w-3 h-3 mt-0.5 flex-shrink-0 opacity-70" />
                             "{logistics.weather?.advice}"
                          </div>
                      </div>

                      {/* Schedule Timeline */}
                        <div className="bg-cine-800 border border-cine-700 rounded-xl p-6 min-h-[220px]">
                            <h3 className="text-white font-bold mb-6 flex items-center justify-between">
                                <span className="flex items-center gap-2"><Clock className="w-5 h-5 text-cine-text" /> Day Schedule</span>
                                <span className="text-[10px] text-gray-500 font-normal bg-cine-900 border border-cine-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                                   <Wand2 className="w-3 h-3" /> Auto-Generated
                                </span>
                            </h3>
                            <div className="relative border-l-2 border-cine-700 ml-3 space-y-6 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                                {(logistics.schedule || []).map((item, i) => (
                                    <div key={i} className="relative pl-6">
                                        <div className="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full bg-cine-800 border-2 border-cine-500 z-10"></div>
                                        <div className="flex flex-col">
                                            <div className="flex items-baseline justify-between gap-4">
                                                <h4 className="text-white font-medium text-sm">{item.activity}</h4>
                                                <span className="text-cine-accent font-mono text-xs font-bold whitespace-nowrap">{item.time}</span>
                                            </div>
                                            <div className="flex justify-between items-center mt-1">
                                                <p className="text-gray-500 text-xs truncate max-w-[70%]">{item.notes}</p>
                                                <span className="text-[10px] text-gray-600 bg-cine-900 px-1.5 py-0.5 rounded">{item.duration}</span>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                  </div>

                  {/* Detailed Logistics Grid (Compact) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="bg-cine-800 border border-cine-700 rounded-xl p-4 hover:border-cine-600 transition-colors">
                          <h4 className="text-purple-300 font-bold mb-2 flex items-center gap-2 text-sm">
                              <FileText className="w-4 h-4" /> Permits
                          </h4>
                          <p className="text-xs text-gray-400 leading-relaxed line-clamp-3">{logistics.permits}</p>
                      </div>
                      <div className="bg-cine-800 border border-cine-700 rounded-xl p-4 hover:border-cine-600 transition-colors">
                          <h4 className="text-red-300 font-bold mb-2 flex items-center gap-2 text-sm">
                              <ShieldAlert className="w-4 h-4" /> Safety
                          </h4>
                          <p className="text-xs text-gray-400 leading-relaxed line-clamp-3">{logistics.safety}</p>
                      </div>
                      <div className="bg-cine-800 border border-cine-700 rounded-xl p-4 hover:border-cine-600 transition-colors">
                          <h4 className="text-blue-300 font-bold mb-2 flex items-center gap-2 text-sm">
                              <Truck className="w-4 h-4" /> Transport
                          </h4>
                          <p className="text-xs text-gray-400 leading-relaxed line-clamp-3">{logistics.transportation}</p>
                      </div>
                      <div className="bg-cine-800 border border-cine-700 rounded-xl p-4 hover:border-cine-600 transition-colors">
                          <h4 className="text-orange-300 font-bold mb-2 flex items-center gap-2 text-sm">
                              <Utensils className="w-4 h-4" /> Catering
                          </h4>
                          <p className="text-xs text-gray-400 leading-relaxed line-clamp-3">{logistics.catering}</p>
                      </div>
                  </div>
                  
                  {/* Shot Breakdown & Equipment Row */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      {/* Shot List */}
                      <div className="lg:col-span-2 bg-cine-800 border border-cine-700 rounded-xl p-6">
                          <h3 className="text-white font-bold mb-4 flex items-center gap-2">
                              <CheckCircle2 className="w-5 h-5 text-cine-accent" /> Shot List & Complexity
                          </h3>
                          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                              {scene.shots.map((shot) => (
                                  <div key={shot.id} className="flex items-center justify-between p-3 bg-cine-900/50 rounded-lg border border-cine-800 hover:border-cine-700 transition-colors">
                                      <div className="flex items-center gap-3">
                                          <span className="bg-cine-950 text-cine-400 text-xs font-mono font-bold px-2 py-1 rounded border border-cine-800">#{shot.shotNumber}</span>
                                          <div>
                                              <div className="text-sm font-medium text-white flex items-center gap-2">
                                                  {shot.shotType}
                                                  <span className="w-1 h-1 bg-gray-600 rounded-full"></span>
                                                  <span className="text-gray-400 font-normal">{shot.framing}</span>
                                              </div>
                                          </div>
                                      </div>
                                      <ComplexityBadge level={shot.complexity} />
                                  </div>
                              ))}
                          </div>
                      </div>

                      {/* Equipment List */}
                      <div className="lg:col-span-1 bg-cine-800 border border-cine-700 rounded-xl p-6">
                          <h3 className="text-white font-bold mb-4 flex items-center gap-2">
                              <Camera className="w-5 h-5 text-cine-accent" /> Gear List
                          </h3>
                          <div className="space-y-2 max-h-[300px] overflow-y-auto custom-scrollbar">
                              {(logistics.equipment || []).map((item, i) => (
                                  <div key={i} className="flex items-start gap-3 p-2.5 bg-cine-900/50 rounded border border-cine-700/50">
                                      <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-cine-500 flex-shrink-0"></div>
                                      <span className="text-xs text-gray-300 leading-snug">{item}</span>
                                  </div>
                              ))}
                          </div>
                      </div>
                  </div>
              </div>

              {/* RIGHT COLUMN: AI Assistant (Narrower, Sticky) */}
              <div className="xl:col-span-1 flex flex-col bg-cine-900 border border-cine-700 rounded-xl overflow-hidden shadow-2xl h-full sticky top-0 flex-shrink-0">
                  <div className="bg-cine-800 p-4 border-b border-cine-700 flex items-center justify-between relative z-10 shadow-md">
                      <div>
                          <h3 className="text-white font-bold flex items-center gap-2 text-sm">
                              <Bot className="w-4 h-4 text-cine-accent" /> 1st A.D.
                          </h3>
                          <p className="text-[10px] text-gray-400 ml-6">Production Assistant</p>
                      </div>
                      <span className="px-2 py-0.5 bg-green-900/50 text-green-400 text-[10px] rounded-full border border-green-800 uppercase font-bold tracking-wider flex items-center gap-1">
                          <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span> Live
                      </span>
                  </div>

                  <div className="flex-grow overflow-y-auto p-4 space-y-4 custom-scrollbar bg-cine-950/50">
                      {(logistics.chatHistory || []).length === 0 && (
                          <div className="text-center text-gray-500 mt-10">
                              <Sparkles className="w-8 h-8 mx-auto mb-2 opacity-20" />
                              <p className="text-xs">Analyzing plan logistics...</p>
                          </div>
                      )}
                      
                      {(logistics.chatHistory || []).map((msg) => (
                          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                              <div className="flex gap-2 max-w-[90%]">
                                  {msg.role === 'model' && (
                                      <div className="w-6 h-6 rounded-full bg-cine-800 border border-cine-700 flex items-center justify-center flex-shrink-0 mt-1 shadow-sm">
                                          <Bot className="w-3 h-3 text-cine-accent" />
                                      </div>
                                  )}
                                  
                                  <div className={`
                                      px-3 py-2 text-xs leading-relaxed shadow-sm
                                      ${msg.role === 'user' 
                                          ? 'bg-gradient-to-br from-cine-700 to-cine-600 text-white rounded-2xl rounded-tr-none font-medium border border-cine-500' 
                                          : 'bg-cine-800 text-gray-300 border border-cine-700 rounded-2xl rounded-tl-none'}
                                  `}>
                                      {msg.text}
                                  </div>
                              </div>
                          </div>
                      ))}
                      {isChatLoading && (
                          <div className="flex justify-start">
                              <div className="flex gap-2">
                                  <div className="w-6 h-6 rounded-full bg-cine-800 border border-cine-700 flex items-center justify-center flex-shrink-0 mt-1">
                                      <Bot className="w-3 h-3 text-cine-accent" />
                                  </div>
                                  <div className="bg-cine-800 rounded-2xl rounded-tl-none px-3 py-2 border border-cine-700 flex items-center gap-2">
                                      <Loader2 className="w-3 h-3 animate-spin text-cine-accent" />
                                      <span className="text-[10px] text-gray-400">Thinking...</span>
                                  </div>
                              </div>
                          </div>
                      )}
                      <div ref={chatEndRef} />
                  </div>

                  {/* Quick Action Chips */}
                  <div className="bg-cine-800 border-t border-cine-700 px-3 py-2 overflow-x-auto whitespace-nowrap custom-scrollbar flex gap-2">
                      {QUICK_ACTIONS.map((action, i) => (
                          <button
                              key={i}
                              onClick={() => handleQuickAction(action)}
                              className="px-2 py-1 bg-cine-900 hover:bg-cine-700 border border-cine-700 rounded-full text-[10px] text-cine-300 hover:text-white transition-colors flex items-center gap-1 flex-shrink-0"
                          >
                              {action}
                          </button>
                      ))}
                  </div>

                  <form onSubmit={handleSendMessage} className="p-2 bg-cine-800 border-t border-cine-700">
                      <div className="relative flex items-center gap-2">
                          <input 
                              ref={inputRef}
                              type="text" 
                              value={chatInput}
                              onChange={(e) => setChatInput(e.target.value)}
                              placeholder="Type a message..."
                              className="flex-grow bg-cine-900 border border-cine-600 rounded-lg py-2 pl-3 pr-8 text-white focus:ring-1 focus:ring-cine-accent outline-none text-xs placeholder-gray-500 transition-all"
                              disabled={isChatLoading}
                          />
                          <button 
                              type="submit"
                              disabled={!chatInput.trim() || isChatLoading}
                              className="p-2 bg-cine-accent hover:bg-yellow-400 text-cine-900 rounded-lg transition-colors disabled:opacity-50 disabled:bg-cine-700 disabled:text-gray-500"
                          >
                              <ArrowRight className="w-4 h-4" />
                          </button>
                      </div>
                  </form>
              </div>
          </div>
      ) : (
          <div className="text-center py-24 border-2 border-dashed border-cine-700 rounded-xl bg-cine-900/30">
              <HardHat className="w-16 h-16 text-cine-700 mx-auto mb-4" />
              <h3 className="text-xl font-bold text-white mb-2">No Plan Generated Yet</h3>
              <p className="text-gray-500 max-w-md mx-auto mb-6">
                  Enter the specific shooting location and date above to generate a comprehensive logistics plan including weather, legal requirements, and AI assistance.
              </p>
          </div>
      )}

    </div>
  );
};