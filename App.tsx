import React, { useState, useCallback } from 'react';
import { GoogleGenAI, Modality } from "@google/genai";

// Helper component for loading spinner, defined outside the main component
const Spinner: React.FC = () => (
    <svg className="animate-spin -ml-1 mr-2 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
    </svg>
);

// Main App Component
const App: React.FC = () => {
    // State Management
    const [companyInfo, setCompanyInfo] = useState<string>('');
    const [targetAudience, setTargetAudience] = useState<string>('');
    const [tweetVibe, setTweetVibe] = useState<string>('Authoritative & Professional');
    const [tweetTemplate, setTweetTemplate] = useState<string>('General Post');
    const [generateImageWithTweet, setGenerateImageWithTweet] = useState<boolean>(false);
    const [imageTheme, setImageTheme] = useState<string>('Abstract');
    const [companyNameForLogo, setCompanyNameForLogo] = useState<string>('');
    const [generatedTweets, setGeneratedTweets] = useState<string[]>([]);
    const [strategicAngle, setStrategicAngle] = useState<string | null>(null);
    const [generatedTweetImage, setGeneratedTweetImage] = useState<string | null>(null);
    const [generatedLogo, setGeneratedLogo] = useState<string | null>(null);
    const [isTweetsLoading, setIsTweetsLoading] = useState<boolean>(false);
    const [isLogoLoading, setIsLogoLoading] = useState<boolean>(false);
    const [isRateLimited, setIsRateLimited] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [copiedTweetIndex, setCopiedTweetIndex] = useState<number | null>(null);

    // Initialize the Gemini API client
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

    // --- Input Validation ---
    const MAX_INPUT_LENGTH = 2000;

    const validateInput = (input: string): string | null => {
        const trimmedInput = input.trim();
        if (trimmedInput.length > MAX_INPUT_LENGTH) {
            return `Input cannot exceed ${MAX_INPUT_LENGTH} characters.`;
        }
        if (trimmedInput.startsWith('http://') || trimmedInput.startsWith('https://')) {
            try {
                new URL(trimmedInput); // This will throw an error if the URL is invalid
            } catch (_) {
                return "The provided URL is not valid. Please check the format (e.g., 'https://...').";
            }
        }
        return null;
    };
    
    // Function to generate prompts based on selected vibe and template
    const getSystemInstruction = () => {
        const audienceClause = `Tailor the content to appeal to an audience of '${targetAudience || 'a general audience'}'.`;
        const baseInstruction = `You are an expert Social Media Strategist and Content Creator who has managed multi-million dollar brands. Your task is to automate your own strategic thinking.
1.  **Research First:** You MUST use your web search capabilities to find the latest news, articles, and trending conversations (especially on Twitter/X) related to the user's topic. This real-time context is critical.
2.  **Formulate a Strategy:** Based on your research, devise a single, clear 'Strategic Angle' for the content. This is the core idea or narrative hook.
3.  **Generate Content:** Create 3-5 distinct, high-engagement social media posts (optimized for Twitter/X and LinkedIn) based on your strategy.
4.  **Format Output:** Your final output MUST be in this format: First, the strategic angle, then the tweets. Example:
    Strategic Angle: Leverage the recent industry report to position the brand as a forward-thinking leader.
    ---TWEET---
    Tweet 1 content...
    ---TWEET---
    Tweet 2 content...`;

        const humanizationInstruction = `
**Core Directives for Authentic & High-Conversion Content:**
1.  **Human-Centric Voice:** Write from a first-person perspective ("We believe," "Our latest discovery...") to foster a direct connection. Eliminate all corporate jargon. The tone should be authentic, insightful, and confident.
2.  **Build a Narrative, Not an Ad:** Don't just announce; tell a compelling story. Explain the 'why' behind the news to spark curiosity and make the audience feel like insiders on a journey.
3.  **Drive Authentic Engagement:** End posts with thoughtful, open-ended questions that invite genuine conversation, not just clicks. The goal is to build a community and convert passive followers into active brand advocates.
4.  **Optimize for Trust, Not Clicks:** Use 2-3 highly relevant, specific hashtags. Create unique post variations to avoid appearing spammy. Authenticity is your primary defense against spam filters and audience cynicism.
`;

        let vibeInstruction = '';
        switch (tweetVibe) {
            case 'Witty & Insightful':
                vibeInstruction = 'The tone should be witty, clever, and insightful. Use smart humor and sharp observations to grab attention.';
                break;
            case 'Inspirational & Visionary':
                vibeInstruction = 'The tone should be uplifting and visionary. Focus on the future, big ideas, growth, and positive impact.';
                break;
            case 'Relatable & Authentic':
                vibeInstruction = 'The tone should be grounded and authentic. Use a conversational voice, share relatable experiences, and build trust through transparency.';
                break;
            case 'Authoritative & Professional':
            default:
                vibeInstruction = 'The tone should be authoritative, professional, and informative. Position the brand as a credible expert in its field.';
                break;
        }

        let templateInstruction = '';
        switch (tweetTemplate) {
            case 'Product Launch':
                templateInstruction = "Frame the content as a product launch. Build excitement, highlight transformative benefits (not just features), and create a sense of urgency or exclusivity.";
                break;
            case 'Company Update':
                templateInstruction = "Frame the content as a significant company update (e.g., milestone, partnership). Explain its impact on the industry and the audience.";
                break;
            case 'Event Promotion':
                templateInstruction = "Frame the content to promote an upcoming event. Focus on the value for attendees and create a fear of missing out (FOMO).";
                break;
            case 'Holiday Greeting':
                templateInstruction = "Frame the content as a thoughtful and brand-aligned holiday greeting. Avoid generic messages.";
                break;
            case 'General Post':
            default:
                templateInstruction = "The content should be general-purpose posts based on your strategic analysis of the provided topic.";
                break;
        }

        return `${baseInstruction}\n${humanizationInstruction}\n\n**Vibe & Tone:** ${vibeInstruction}\n\n**Framework:** ${templateInstruction}\n\n**Audience:** ${audienceClause}`;
    };


    // Function to generate tweets and optionally an image
    const handleGenerateTweets = useCallback(async () => {
        if (!companyInfo.trim()) {
            setError("Please provide a primary topic, keyword, or URL first.");
            return;
        }
        
        const validationError = validateInput(companyInfo);
        if (validationError) {
            setError(validationError);
            return;
        }

        if (isRateLimited || isTweetsLoading) return;

        setIsTweetsLoading(true);
        setError(null);
        setGeneratedTweets([]);
        setGeneratedTweetImage(null);
        setStrategicAngle(null);

        const systemInstruction = getSystemInstruction();
        const userContent = `Topic Information: ${companyInfo}`;

        try {
            const tweetGenerationPromise = ai.models.generateContent({
                model: 'gemini-2.5-pro', // Using a more powerful model for strategic tasks
                contents: userContent,
                config: {
                    systemInstruction: systemInstruction,
                    tools: [{ googleSearch: {} }],
                }
            });

            let imageGenerationPromise = Promise.resolve(null);
            if (generateImageWithTweet) {
                const imagePrompt = `Generate a visually compelling, high-quality image suitable for a social media post. The image should be in a '${imageTheme}' style and relate to the topic of: '${companyInfo}'. The image should be visually interesting and abstract, avoiding literal interpretations or text.`;
                imageGenerationPromise = ai.models.generateContent({
                    model: 'gemini-2.5-flash-image',
                    contents: { parts: [{ text: imagePrompt }] },
                    config: {
                        responseModalities: [Modality.IMAGE],
                    }
                });
            }

            const [tweetResponse, imageResponse] = await Promise.all([tweetGenerationPromise, imageGenerationPromise]);
            
            if (tweetResponse) {
                const fullResponseText = tweetResponse.text;
                let tweetsText = fullResponseText;

                // Extract the Strategic Angle
                const angleMatch = fullResponseText.match(/Strategic Angle:(.*?)(\n---TWEET---|$)/is);

                if (angleMatch && angleMatch[1]) {
                    setStrategicAngle(angleMatch[1].trim());
                    tweetsText = fullResponseText.substring(angleMatch[0].length);
                }
                
                const tweetsArray = tweetsText.split('---TWEET---').map(t => t.trim()).filter(t => t);
                setGeneratedTweets(tweetsArray);
            }

            if (imageResponse) {
                const imagePart = imageResponse.candidates?.[0]?.content?.parts?.find(part => part.inlineData);
                if (imagePart && imagePart.inlineData) {
                    setGeneratedTweetImage(imagePart.inlineData.data);
                } else {
                     console.warn("Image generation was requested but no image data was received.");
                }
            }
            
            setIsRateLimited(true);
            setTimeout(() => setIsRateLimited(false), 5000);
        } catch (e) {
            console.error(e);
            setError("Failed to generate content. The model may be unavailable or the request was filtered. Please try again.");
        } finally {
            setIsTweetsLoading(false);
        }
    }, [companyInfo, targetAudience, tweetVibe, tweetTemplate, ai.models, isRateLimited, isTweetsLoading, generateImageWithTweet, imageTheme]);

    // Function to generate a logo
    const handleGenerateLogo = useCallback(async () => {
        if (!companyNameForLogo.trim()) {
            setError("Please enter a company name for the logo.");
            return;
        }
        setIsLogoLoading(true);
        setError(null);
        setGeneratedLogo(null);

        const prompt = `Generate a single, modern, minimalist logo concept for a company named '${companyNameForLogo}'. The logo should be clean, abstract, and suitable for a square social media profile picture. Do not include any text in the image.`;
        
        try {
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts: [{ text: prompt }] },
                config: {
                    responseModalities: [Modality.IMAGE],
                }
            });

            const imagePart = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData);
            if (imagePart && imagePart.inlineData) {
                setGeneratedLogo(imagePart.inlineData.data);
            } else {
                throw new Error("No image data received from the API.");
            }
        } catch (e) {
            console.error(e);
            setError("Failed to generate the logo. The model might be unavailable, or the request was filtered.");
        } finally {
            setIsLogoLoading(false);
        }
    }, [companyNameForLogo, ai.models]);
    
    // Function to copy tweet text to clipboard
    const handleCopyTweet = (text: string, index: number) => {
        navigator.clipboard.writeText(text).then(() => {
            setCopiedTweetIndex(index);
            setTimeout(() => {
                setCopiedTweetIndex(null);
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy text: ', err);
            setError("Could not copy text to clipboard.");
        });
    };

    const contentResultsTitle = "Generated Content Strategy";

    return (
        <div className="bg-gray-900 min-h-screen text-white font-sans p-4 sm:p-6 lg:p-8">
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <header className="text-center mb-10">
                    <h1 className="text-5xl md:text-6xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 via-pink-500 to-red-500">
                        vibeTweet Pro
                    </h1>
                    <p className="text-gray-400 mt-2 text-lg">Your Automated Social Media Strategist</p>
                </header>

                {/* Error Display */}
                {error && (
                    <div className="bg-red-900 border border-red-700 text-red-200 px-4 py-3 rounded-lg relative mb-6" role="alert">
                        <strong className="font-bold">Oops! </strong>
                        <span className="block sm:inline">{error}</span>
                    </div>
                )}

                {/* Main Content Grid */}
                <main className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Left Column: Content Strategy Engine */}
                    <div className="bg-gray-800/50 p-6 rounded-2xl shadow-lg border border-gray-700">
                        <h2 className="text-2xl font-bold mb-4 text-purple-300">Content Strategy Engine</h2>
                        <div className="space-y-4">
                            {/* Vibe and Template Selectors */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="tweet-vibe" className="block text-sm font-medium text-gray-300 mb-1">Content Vibe</label>
                                    <select id="tweet-vibe" value={tweetVibe} onChange={(e) => setTweetVibe(e.target.value)} className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-shadow duration-200">
                                        <option>Authoritative & Professional</option>
                                        <option>Witty & Insightful</option>
                                        <option>Inspirational & Visionary</option>
                                        <option>Relatable & Authentic</option>
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="tweet-template" className="block text-sm font-medium text-gray-300 mb-1">Content Framework</label>
                                    <select id="tweet-template" value={tweetTemplate} onChange={(e) => setTweetTemplate(e.target.value)} className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-shadow duration-200">
                                        <option>General Post</option>
                                        <option>Product Launch</option>
                                        <option>Company Update</option>
                                        <option>Event Promotion</option>
                                        <option>Holiday Greeting</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label htmlFor="target-audience" className="block text-sm font-medium text-gray-300 mb-1">Target Audience (Optional)</label>
                                <input type="text" id="target-audience" value={targetAudience} onChange={(e) => setTargetAudience(e.target.value)} placeholder="e.g., 'Software Developers', 'Marketers'" className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-shadow duration-200" />
                            </div>
                            <div>
                                <label htmlFor="company-info" className="block text-sm font-medium text-gray-300 mb-1">Primary Topic, Keyword, or URL</label>
                                <textarea id="company-info" value={companyInfo} onChange={(e) => setCompanyInfo(e.target.value)} placeholder="Enter a topic, press release, news article URL, or any core idea for the AI to research and build upon..." className="w-full h-40 p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-shadow duration-200 resize-none" />
                            </div>
                            {/* Image Generation Toggle and Input */}
                            <div className="bg-gray-900/50 p-4 rounded-lg border border-gray-700">
                                <div className="flex items-center space-x-3">
                                    <input type="checkbox" id="generate-image-toggle" checked={generateImageWithTweet} onChange={(e) => setGenerateImageWithTweet(e.target.checked)} className="h-5 w-5 rounded border-gray-500 bg-gray-800 text-purple-600 focus:ring-purple-500" />
                                    <label htmlFor="generate-image-toggle" className="font-medium text-gray-300">Generate an accompanying image</label>
                                </div>
                                {generateImageWithTweet && (
                                    <div className="mt-4">
                                        <label htmlFor="image-theme" className="block text-sm font-medium text-gray-400 mb-1">Image Theme</label>
                                        <input type="text" id="image-theme" value={imageTheme} onChange={(e) => setImageTheme(e.target.value)} placeholder="e.g., 'Abstract', 'Futuristic', 'Minimalist'" className="w-full p-3 bg-gray-800 border border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition-shadow duration-200" />
                                    </div>
                                )}
                            </div>
                            <button onClick={handleGenerateTweets} disabled={isTweetsLoading || isRateLimited} className="w-full flex items-center justify-center bg-purple-600 hover:bg-purple-700 disabled:bg-purple-800 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-lg transition-colors duration-200">
                                {isTweetsLoading ? <><Spinner /> Strategizing...</> : isRateLimited ? 'Please wait...' : 'Generate Content Strategy'}
                            </button>
                        </div>
                    </div>

                    {/* Right Column: Logo Generation */}
                    <div className="bg-gray-800/50 p-6 rounded-2xl shadow-lg border border-gray-700">
                        <h2 className="text-2xl font-bold mb-4 text-cyan-300">Brand Asset Generation</h2>
                        <div className="space-y-4">
                             <label htmlFor="company-name" className="block text-sm font-medium text-gray-300">Company Name for Logo</label>
                            <input type="text" id="company-name" value={companyNameForLogo} onChange={(e) => setCompanyNameForLogo(e.target.value)} placeholder="e.g., 'Quantum Leap Inc.'" className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 transition-shadow duration-200" />
                            <button onClick={handleGenerateLogo} disabled={isLogoLoading} className="w-full flex items-center justify-center bg-cyan-600 hover:bg-cyan-700 disabled:bg-cyan-800 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-lg transition-colors duration-200">
                                {isLogoLoading ? <><Spinner /> Generating...</> : 'Generate Logo Idea'}
                            </button>
                        </div>
                    </div>
                </main>

                {/* Results Area */}
                <section className="mt-12">
                     <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        {/* Tweet and Image Results */}
                        <div>
                           <h3 className="text-3xl font-bold mb-6 text-purple-300">{contentResultsTitle}</h3>
                            {isTweetsLoading && !strategicAngle && <p className="text-gray-400">The AI is researching and strategizing...</p>}

                            {/* Strategic Angle */}
                            {strategicAngle && (
                                <div className="mb-8">
                                    <h4 className="text-xl font-bold mb-3 text-purple-200">Strategic Angle</h4>
                                    <blockquote className="bg-gray-800/70 p-4 rounded-lg border-l-4 border-purple-500">
                                        <p className="text-gray-300 italic">"{strategicAngle}"</p>
                                    </blockquote>
                                </div>
                            )}

                            {/* Accompanying Image Result */}
                            {generateImageWithTweet && (isTweetsLoading || generatedTweetImage) && (
                                <div className="mb-8">
                                    <h4 className="text-xl font-bold mb-4 text-purple-200">Generated Image</h4>
                                    <div className="bg-gray-800/50 p-4 rounded-2xl aspect-video flex items-center justify-center border border-gray-700 min-h-[200px]">
                                        {isTweetsLoading && !generatedTweetImage && (
                                            <div className="w-full h-full bg-gray-700 rounded-lg animate-pulse"></div>
                                        )}
                                        {generatedTweetImage && (
                                            <img src={`data:image/png;base64,${generatedTweetImage}`} alt="AI Generated for tweet" className="max-w-full max-h-full object-contain rounded-lg"/>
                                        )}
                                    </div>
                                </div>
                            )}

                           <h4 className="text-xl font-bold mb-4 text-purple-200">Generated Posts</h4>
                           <div className="space-y-4">
                               {generatedTweets.map((tweet, index) => (
                                   <div key={index} className="bg-gray-800 p-4 rounded-lg shadow-md border border-gray-700 group relative">
                                       <p className="text-gray-200 whitespace-pre-wrap">{tweet}</p>
                                        <button onClick={() => handleCopyTweet(tweet, index)} className="absolute top-2 right-2 bg-gray-700 hover:bg-gray-600 text-white text-xs font-bold py-1 px-2 rounded-md opacity-0 group-hover:opacity-100 transition-opacity" aria-label={`Copy tweet ${index + 1}`}>
                                           {copiedTweetIndex === index ? 'Copied!' : 'Copy'}
                                        </button>
                                   </div>
                               ))}
                           </div>
                        </div>

                        {/* Logo Result */}
                        <div>
                             <h3 className="text-3xl font-bold mb-6 text-cyan-300">Generated Logo Idea</h3>
                             <div className="bg-gray-800/50 p-4 rounded-2xl aspect-square flex items-center justify-center border border-gray-700 min-h-[200px]">
                                {isLogoLoading && <div className="w-full h-full bg-gray-700 rounded-lg animate-pulse"></div>}
                                {generatedLogo && !isLogoLoading && (
                                    <img src={`data:image/png;base64,${generatedLogo}`} alt="AI Generated Logo" className="max-w-full max-h-full object-contain rounded-lg"/>
                                )}
                                {!generatedLogo && !isLogoLoading && (
                                    <p className="text-gray-500">Your generated logo will appear here.</p>
                                )}
                             </div>
                        </div>
                     </div>
                </section>
            </div>
        </div>
    );
};

export default App;
