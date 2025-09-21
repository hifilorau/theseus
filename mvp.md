MVP Strategy: "Show, Don't Tell"
Core Value Prop: Users input a task and see two AI minds working together to produce better results than either could alone.
Week 1 MVP - "The Simplest Thing That Could Work"
Single Feature: Dual-LLM brainstorming comparison

User enters a prompt (e.g., "Help me plan a marketing campaign for eco-friendly coffee")
System simultaneously calls Claude (creative/nuanced) and GPT-4 (structured/analytical)
Shows both responses side-by-side
Adds a simple "synthesis" step where one model reviews the other's output and creates a combined response

Tech Stack (minimal complexity):
- Next.js 15 (App Router)
- Simple API routes (/api/dual-chat) (in second feature we bring in /api/theseus which becomes our orchestrator)
- Direct OpenAI + Anthropic SDK calls (no middleware yet)
- Basic UI with 3-column layout: Input | Response A | Response B | Synthesis

MVP User Flow:

** First Feature
Land on page with simple text area: "Describe what you need help with"
Click "Get AI Collaboration"
See loading states for both models
View side-by-side responses with clear labels
See synthesis response at bottom

** Second Feature
The "Conversation" Mode: Let the AIs actually talk to each other

After initial responses, add "Let them discuss this" button
Claude responds to GPT's answer, GPT responds to Claude's
Show this mini-conversation thread
Final synthesis incorporates the back-and-forth

This is where users will go "holy shit" - seeing AIs actually collaborate and build on each other's idea

This second feature brings in Theseus:
Theseus Implementation Strategy
API Route: /api/theseus-chat
Core Function: Theseus acts as the "conversation moderator" - it decides:

What should Claude focus on vs GPT-4?
Should they respond to each other's points?
When is the conversation "complete"?
What's the final synthesized answer?

Tool Calling Structure:
// Theseus tools
const theseusTools = [
  {
    type: "function",
    function: {
      name: "ask_claude",
      description: "Send a targeted question/task to Claude",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          focus_area: { type: "string", enum: ["creative", "analytical", "critical_thinking", "synthesis"] }
        }
      }
    }
  },
  {
    type: "function", 
    function: {
      name: "ask_gpt",
      description: "Send a targeted question/task to GPT-4",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          focus_area: { type: "string", enum: ["structured", "factual", "systematic", "verification"] }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "conversation_complete",
      description: "Mark conversation as complete and provide final synthesis",
      parameters: {
        type: "object", 
        properties: {
          final_answer: { type: "string" },
          confidence_score: { type: "number" },
          reasoning: { type: "string" }
        }
      }
    }
  }
];

Orchestration Logic
Theseus System Prompt:
You are Theseus, an AI orchestrator managing conversations between Claude (creative, nuanced) and GPT-4 (structured, analytical). 

Your job:
1. Analyze the user's request and determine the best collaboration strategy
2. Ask each AI to contribute their strengths to the problem
3. Decide if they should respond to each other's ideas (max 2 rounds)
4. Synthesize their contributions into a superior final answer
5. Only call conversation_complete when you have a comprehensive response

Keep conversations focused and valuable. Don't let them ramble.
Smart Orchestration Patterns
Simple Tasks (factual questions):

Theseus → GPT-4 for main answer
Theseus → Claude for perspective/nuance check
Synthesis → Done (2 API calls total)

Complex Tasks (brainstorming, strategy):

Theseus → Both with different angles
Theseus → Cross-pollination round (each responds to other's ideas)
Theseus → Final synthesis (5-6 API calls total)

Creative Tasks:

Theseus → Claude leads creative exploration
Theseus → GPT-4 structures and builds on ideas
Synthesis → Done (3-4 API calls)

Implementation Flow
// /api/theseus-chat.js
export default async function handler(req, res) {
  const { prompt } = req.body;
  const conversationLog = [];
  
  let theseusResponse = await callOpenAI({
    model: "gpt-4o", // Fast + cheap for orchestration
    messages: [
      { role: "system", content: THESEUS_SYSTEM_PROMPT },
      { role: "user", content: `Help the user with: ${prompt}` }
    ],
    tools: theseusTools
  });
  
  // Handle tool calls in loop
  while (theseusResponse.tool_calls) {
    for (let call of theseusResponse.tool_calls) {
      if (call.function.name === "ask_claude") {
        const result = await callClaude(call.function.arguments.prompt);
        conversationLog.push({ agent: "Claude", response: result });
        // Add to Theseus context
      }
      else if (call.function.name === "ask_gpt") {
        const result = await callOpenAI_Direct(call.function.arguments.prompt);  
        conversationLog.push({ agent: "GPT-4", response: result });
      }
      else if (call.function.name === "conversation_complete") {
        return res.json({
          conversation: conversationLog,
          synthesis: call.function.arguments.final_answer,
          confidence: call.function.arguments.confidence_score
        });
      }
    }
    
    // Get next Theseus decision
    theseusResponse = await callOpenAI({
      // Continue conversation with updated context
    });
  }
}

User Experience
Week 2 UI Addition:

Add toggle: "Simple Mode" vs "Orchestrated Mode"
Orchestrated mode shows conversation timeline:
🧠 Theseus: Analyzing your request...
  🔵 Asking Claude to explore creative angles...
  ⚪ Claude: [Response shows with typing animation]
  🟡 Asking GPT-4 to structure the approach...
  ⚪ GPT-4: [Response shows]
  🔵 Having Claude respond to GPT-4's structure...
  🧠 Synthesizing final answer...
  ✅ Complete!
  
  Cost & Performance Benefits
Smart Cost Management:

Theseus (GPT-4o): ~$0.01 per orchestration decision
Only calls expensive models when needed
Can abort conversations early if simple answer suffices
Average conversation cost: $0.05-0.15 vs $0.30+ for naive approaches

Better Outcomes:

Targeted questions get better responses
Cross-pollination creates novel insights
Natural conversation flow vs forced synthesis
Built-in quality control (Theseus evaluates completeness)
