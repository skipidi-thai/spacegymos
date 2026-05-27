
'use client';

import React, { useState, useRef } from 'react';
import { 
  Upload, 
  FileText, 
  X, 
  Sparkles, 
  BarChart3, 
  PieChart, 
  CheckCircle2, 
  AlertCircle,
  Download,
  Loader2 
} from 'lucide-react';

// --- Types ---
interface FileData {
  name: string;
  content: string;
  type: string;
}

interface InfographicData {
  title: string;
  subtitle: string;
  summary: string;
  theme: 'modern-blue' | 'vibrant-orange' | 'eco-green' | 'dark-tech';
  keyStats: Array<{
    value: string;
    label: string;
    trend?: string; // e.g., "+10%"
    status: 'good' | 'bad' | 'neutral';
  }>;
  bulletPoints: Array<{
    title: string;
    description: string;
  }>;
  chartData?: {
    title: string;
    items: Array<{ label: string; value: number }>;
  };
  conclusion: string;
}

// --- Main Component ---
export default function InfographicGeneratorPage() {
  const [apiKey, setApiKey] = useState('');
  const [files, setFiles] = useState<FileData[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false); // New state for file reading
  const [result, setResult] = useState<InfographicData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // --- PDF Helper ---
  const ensurePdfJsLoaded = async () => {
    if ((window as any).pdfjsLib) return;
    return new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload = () => {
        (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve();
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  };

  // --- File Handling ---
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setIsProcessingFiles(true);
      setError(null);
      
      const newFiles: FileData[] = [];
      const fileList = Array.from(e.target.files);

      // Check if we need to load PDF lib
      const hasPdf = fileList.some(f => f.type === 'application/pdf');
      if (hasPdf) {
        try {
          await ensurePdfJsLoaded();
        } catch (err) {
          setError("ไม่สามารถโหลดไลบรารีสำหรับอ่าน PDF ได้ กรุณาตรวจสอบอินเทอร์เน็ต");
          setIsProcessingFiles(false);
          return;
        }
      }

      for (const file of fileList) {
        let content = '';
        
        try {
          if (file.type === 'application/pdf') {
             const arrayBuffer = await file.arrayBuffer();
             const pdf = await (window as any).pdfjsLib.getDocument({ data: arrayBuffer }).promise;
             let fullText = "";
             // Read all pages
             for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map((item: any) => item.str).join(' ');
                fullText += `--- Page ${i} ---\n${pageText}\n`;
             }
             content = fullText;
          } else {
             content = await file.text();
          }

          newFiles.push({
            name: file.name,
            content: content,
            type: file.type
          });
        } catch (err) {
          console.error(`Error reading file ${file.name}:`, err);
          setError(`เกิดข้อผิดพลาดในการอ่านไฟล์ ${file.name}`);
        }
      }
      
      setFiles((prev) => [...prev, ...newFiles]);
      setIsProcessingFiles(false);
      // Reset input value to allow re-uploading same file if needed
      e.target.value = '';
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // --- AI Analysis Logic ---
  const analyzeDocuments = async () => {
    if (!apiKey) {
      setError('กรุณาระบุ API Key ของ Google Gemini');
      return;
    }
    if (files.length === 0) {
      setError('กรุณาอัปโหลดเอกสารอย่างน้อย 1 ไฟล์');
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setResult(null);

    try {
      // 1. Combine file contents
      const combinedContent = files.map(f => `--- File: ${f.name} ---\n${f.content}`).join('\n\n');

      // 2. Prepare the prompt for structured JSON output
      const prompt = `
        คุณคือ AI นักออกแบบ Information Graphic และนักวิเคราะห์ข้อมูลมืออาชีพ
        
        งานของคุณคือ:
        1. อ่านข้อมูลจากเอกสารที่แนบมาทั้งหมด
        2. สรุปประเด็นสำคัญ ตัวเลขสถิติ และข้อมูลเชิงลึก
        3. แปลงข้อมูลเหล่านั้นให้อยู่ในรูปแบบ JSON ที่สมบูรณ์เพื่อนำไปสร้าง Infographic
        
        ข้อกำหนด:
        - วิเคราะห์หาความเชื่อมโยงของข้อมูลจากทุกไฟล์
        - เลือก Theme ที่เหมาะสมกับเนื้อหา (modern-blue, vibrant-orange, eco-green, dark-tech)
        - กำหนด "status" ใน "keyStats" ให้เป็น "good", "bad", หรือ "neutral" ตามความหมายของข้อมูล เพื่อใช้ในการแสดงผล
        - ภาษาไทย: เนื้อหาทั้งหมดต้องเป็นภาษาไทยที่กระชับ อ่านง่าย เหมาะสำหรับการทำ Infographic
        - Output ต้องเป็น JSON เท่านั้น ไม่ต้องมี Markdown ( \`\`\`json ) ครอบ

        Structure ของ JSON ที่ต้องการ:
        {
          "title": "หัวข้อหลักที่ดึงดูดความสนใจ",
          "subtitle": "คำโปรยสั้นๆ ที่สรุปภาพรวม",
          "summary": "บทสรุปสำหรับผู้บริหาร 2-3 บรรทัด",
          "theme": "modern-blue", 
          "keyStats": [
            { "value": "ตัวเลขเด่น (เช่น 50%)", "label": "คำอธิบายตัวเลข", "status": "good", "trend": "ถ้ามี (เช่น +5% YoY)" }
            // ขอ 4 รายการ
          ],
          "bulletPoints": [
            { "title": "ประเด็นสำคัญที่ 1", "description": "รายละเอียดสั้นๆ ของประเด็นที่ 1" }
            // ขอ 3-4 รายการ
          ],
          "chartData": {
            "title": "หัวข้อกราฟที่น่าสนใจ (ถ้ามีข้อมูลเหมาะสม)",
            "items": [ { "label": "A", "value": 10 }, { "label": "B", "value": 20 } ]
          },
          "conclusion": "บทสรุปส่งท้ายที่สร้างแรงบันดาลใจหรือ call-to-action"
        }

        ข้อมูลเอกสาร:
        ${combinedContent.substring(0, 90000)}
      `;

      // 3. Call Gemini API
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
              responseMimeType: "application/json"
          }
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error.message);
      }

      const data = await response.json();
      
      const generatedText = data.candidates[0].content.parts[0].text;
      
      // 4. Parse JSON
      // Remove any markdown block syntax if present
      const cleanJson = generatedText.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsedData: InfographicData = JSON.parse(cleanJson);
      
      setResult(parsedData);

    } catch (err: any) {
      setError(`เกิดข้อผิดพลาด: ${err.message || 'ไม่สามารถวิเคราะห์ข้อมูลได้'}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // --- Rendering Helpers ---
  const getThemeColors = (theme: InfographicData['theme']) => {
    switch(theme) {
      case 'vibrant-orange': return { header: 'from-orange-500 to-red-600', text: 'text-orange-600', border: 'border-orange-500', bg: 'bg-orange-50', statBg: 'bg-orange-50', chartBar: 'bg-orange-500' };
      case 'eco-green': return { header: 'from-emerald-500 to-teal-600', text: 'text-emerald-600', border: 'border-emerald-500', bg: 'bg-emerald-50', statBg: 'bg-emerald-50', chartBar: 'bg-emerald-500' };
      case 'dark-tech': return { header: 'from-slate-700 to-slate-900', text: 'text-sky-400', border: 'border-sky-500', bg: 'bg-slate-800', statBg: 'bg-slate-800/50', chartBar: 'bg-sky-500' };
      default: return { header: 'from-blue-600 to-indigo-700', text: 'text-blue-600', border: 'border-blue-600', bg: 'bg-blue-50', statBg: 'bg-blue-50', chartBar: 'bg-blue-600' };
    }
  };
  
  const getStatColors = (status: InfographicData['keyStats'][0]['status'], theme: InfographicData['theme']) => {
      const isDark = theme === 'dark-tech';
      switch (status) {
        case 'good': return isDark ? 'bg-green-500/10 text-green-400' : 'bg-green-100 text-green-700';
        case 'bad': return isDark ? 'bg-red-500/10 text-red-400' : 'bg-red-100 text-red-700';
        default: return isDark ? 'bg-slate-700 text-slate-300' : 'bg-gray-100 text-gray-700';
      }
  };


  const themeClasses = getThemeColors(result?.theme || 'modern-blue');
  const isDarkTheme = result?.theme === 'dark-tech';

  return (
    <div className="p-4 sm:p-8">
      <h2 className="text-3xl font-bold tracking-tight mb-4">AI Infographic Generator</h2>
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* --- Left Column: Controls --- */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-purple-600 mb-2">
              AI Infographic Gen
            </h1>
            <p className="text-sm text-gray-500 mb-6">
              เปลี่ยนกองเอกสารให้เป็นภาพสรุปสวยงามด้วย Gemini 1.5 Pro
            </p>

            {/* API Key Input */}
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">Google API Key</label>
              <input 
                type="password" 
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="วาง API Key ที่นี่..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              />
            </div>

            {/* File Upload */}
            <div className="mb-6">
              <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">เอกสาร (PDF, Text, MD)</label>
              <div className={`relative border-2 border-dashed rounded-lg p-6 text-center transition-colors group ${isProcessingFiles ? 'bg-gray-100 border-gray-300 cursor-wait' : 'border-gray-300 hover:bg-gray-50 cursor-pointer'}`}>
                
                {isProcessingFiles ? (
                   <div className="flex flex-col items-center justify-center py-2">
                      <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-2" />
                      <p className="text-sm text-gray-500">กำลังอ่านไฟล์...</p>
                   </div>
                ) : (
                  <>
                    <input 
                      type="file" 
                      multiple 
                      onChange={handleFileUpload}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      accept=".txt,.md,.csv,.json,.pdf" 
                    />
                    <Upload className="w-8 h-8 text-gray-400 mx-auto mb-2 group-hover:text-blue-500 transition-colors" />
                    <p className="text-sm text-gray-600">ลากไฟล์มาวาง หรือ คลิกเพื่อเลือก</p>
                    <p className="text-xs text-gray-400 mt-1">รองรับ PDF, TXT, CSV, MD</p>
                  </>
                )}
                
              </div>
            </div>

            {/* File List */}
            {files.length > 0 && (
              <div className="space-y-2 mb-6">
                <p className="text-xs font-semibold text-gray-500">ไฟล์ที่เลือก ({files.length})</p>
                <div className="max-h-40 overflow-y-auto space-y-2">
                  {files.map((f, idx) => (
                    <div key={idx} className="flex items-center justify-between bg-gray-50 p-2 rounded border border-gray-200 text-sm">
                      <div className="flex items-center gap-2 truncate">
                        <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                        <span className="truncate max-w-[150px]">{f.name}</span>
                        {f.type === 'application/pdf' && <span className="text-[10px] bg-red-100 text-red-600 px-1 rounded">PDF</span>}
                      </div>
                      <button onClick={() => removeFile(idx)} className="text-gray-400 hover:text-red-500">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Analyze Button */}
            <button 
              onClick={analyzeDocuments}
              disabled={isAnalyzing || files.length === 0 || isProcessingFiles}
              className={`w-full py-3 px-4 rounded-xl flex items-center justify-center gap-2 font-semibold text-white shadow-lg transition-all ${
                (isAnalyzing || isProcessingFiles || files.length === 0) ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 hover:scale-[1.02]'
              }`}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  กำลังวิเคราะห์ข้อมูล...
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5" />
                  สร้าง Infographic
                </>
              )}
            </button>

            {error && (
              <div className="mt-4 p-3 bg-red-50 text-red-600 text-sm rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {error}
              </div>
            )}
          </div>
        </div>

        {/* --- Right Column: Infographic Display --- */}
        <div className="lg:col-span-2">
          {!result ? (
            <div className="h-full min-h-[500px] flex flex-col items-center justify-center bg-white rounded-2xl border-2 border-dashed border-gray-200 text-gray-400 p-4 text-center">
              <BarChart3 className="w-16 h-16 mb-4 opacity-20" />
              <p className="text-lg font-medium">ผลลัพธ์ Infographic จะแสดงที่นี่</p>
              <p className="text-sm">อัปโหลดไฟล์และระบุ API Key แล้วกดปุ่มเพื่อเริ่มสร้าง</p>
            </div>
          ) : (
            <div className="animate-in fade-in-50 space-y-4">
              {/* Toolbar */}
              <div className="flex justify-end gap-2">
                 <button className="flex items-center gap-1 text-sm text-gray-600 hover:text-blue-600 px-3 py-1 bg-white rounded-lg shadow-sm border border-gray-200">
                   <Download className="w-4 h-4" /> บันทึกภาพ
                 </button>
              </div>

              {/* THE ACTUAL INFOGRAPHIC */}
              <div className={`w-full p-8 rounded-3xl shadow-2xl border ${isDarkTheme ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-gray-100'} transition-all`}>
                
                {/* Header Section */}
                <div className={`rounded-2xl p-8 mb-8 bg-gradient-to-br ${themeClasses.header} text-white relative overflow-hidden`}>
                  <div className="absolute top-0 right-0 -mr-8 -mt-8 w-32 h-32 bg-white opacity-10 rounded-full blur-2xl"></div>
                  <div className="absolute bottom-0 left-0 -ml-8 -mb-8 w-40 h-40 bg-black opacity-10 rounded-full blur-2xl"></div>
                  
                  <h2 className="text-3xl md:text-4xl font-bold mb-2 relative z-10">{result.title}</h2>
                  <p className="text-lg opacity-90 relative z-10">{result.subtitle}</p>
                </div>

                {/* Summary Section */}
                <div className="mb-8">
                   <h3 className={`text-sm font-bold uppercase tracking-wider mb-3 ${themeClasses.text}`}>Overview</h3>
                   <p className={`text-lg leading-relaxed ${isDarkTheme ? 'text-gray-300' : 'text-gray-700'}`}>
                     {result.summary}
                   </p>
                </div>

                {/* Key Stats Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
                  {result.keyStats.map((stat, idx) => (
                    <div key={idx} className={`p-4 rounded-xl ${getStatColors(stat.status, result.theme)}`}>
                      <div className={`text-3xl md:text-4xl font-extrabold mb-1`}>
                        {stat.value}
                      </div>
                      <div className={`text-xs md:text-sm font-medium ${isDarkTheme ? 'opacity-80' : ''}`}>
                        {stat.label}
                      </div>
                      {stat.trend && (
                         <div className="text-xs font-bold text-green-500 mt-1 bg-green-500/10 inline-block px-2 py-0.5 rounded-full">
                           {stat.trend}
                         </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="grid md:grid-cols-5 gap-8 mb-8">
                  {/* Bullet Points */}
                  <div className="md:col-span-3">
                    <h3 className={`text-sm font-bold uppercase tracking-wider mb-4 flex items-center gap-2 ${themeClasses.text}`}>
                      <CheckCircle2 className="w-4 h-4" /> Key Takeaways
                    </h3>
                    <div className="space-y-4">
                      {result.bulletPoints.map((point, idx) => (
                        <div key={idx} className="flex gap-4 items-start">
                           <div className={`mt-1.5 flex-shrink-0 w-2 h-2 rounded-full ${themeClasses.text} opacity-50`}></div>
                          <div>
                            <h4 className={`font-bold ${isDarkTheme ? 'text-gray-200' : 'text-gray-800'}`}>{point.title}</h4>
                            <p className={`text-sm ${isDarkTheme ? 'text-gray-400' : 'text-gray-600'}`}>{point.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Simple Chart Visualization (CSS based) */}
                  {result.chartData && result.chartData.items.length > 0 && (
                    <div className={`md:col-span-2 p-6 rounded-2xl ${isDarkTheme ? 'bg-slate-800' : 'bg-gray-50'}`}>
                      <h3 className={`text-sm font-bold uppercase tracking-wider mb-5 flex items-center gap-2 ${themeClasses.text}`}>
                        <PieChart className="w-4 h-4" /> {result.chartData.title}
                      </h3>
                      <div className="space-y-4">
                        {result.chartData.items.map((item, idx) => {
                          const maxValue = Math.max(...result.chartData!.items.map(i => i.value));
                          const widthPercent = maxValue > 0 ? (item.value / maxValue) * 100 : 0;
                          return (
                            <div key={idx}>
                              <div className="flex justify-between text-xs mb-1 font-medium">
                                <span className={isDarkTheme ? 'text-gray-300' : 'text-gray-600'}>{item.label}</span>
                                <span className={isDarkTheme ? 'text-gray-200' : 'text-gray-800'}>{item.value.toLocaleString()}</span>
                              </div>
                              <div className={`w-full h-2.5 rounded-full ${isDarkTheme ? 'bg-slate-700' : 'bg-gray-200'}`}>
                                <div 
                                  className={`h-2.5 rounded-full transition-all duration-1000 ${themeClasses.chartBar}`} 
                                  style={{ width: `${widthPercent}%` }}
                                ></div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Conclusion */}
                <div className={`p-6 rounded-xl border-l-4 ${themeClasses.bg} ${themeClasses.border}`}>
                  <div className="flex gap-3">
                    <Sparkles className={`w-5 h-5 flex-shrink-0 ${themeClasses.text}`} />
                    <p className={`text-sm italic font-medium ${isDarkTheme ? 'text-gray-300' : 'text-gray-700'}`}>
                      "{result.conclusion}"
                    </p>
                  </div>
                </div>

              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

