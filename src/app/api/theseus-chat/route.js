import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const THESEUS_SYSTEM_PROMPT = `You are Theseus, an AI orchestrator managing conversations between Claude (creative, nuanced) and GPT-4 (structured, analytical).

Your job:
1. Analyze the user's request and determine the best collaboration strategy
2. Ask each AI to contribute their strengths to the problem
3. Decide if they should respond to each other's ideas (max 2 rounds)
4. Synthesize their contributions into a superior final answer
5. Only call conversation_complete when you have a comprehensive response

Keep conversations focused and valuable. Don't let them ramble.

Available tools:
- ask_claude: Send targeted questions to Claude for creative/nuanced responses
- ask_gpt: Send targeted questions to GPT-4 for structured/analytical responses
- conversation_complete: Mark conversation complete with final synthesis`;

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
          focus_area: {
            type: "string",
            enum: ["creative", "analytical", "critical_thinking", "synthesis"]
          }
        },
        required: ["prompt", "focus_area"]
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
          focus_area: {
            type: "string",
            enum: ["structured", "factual", "systematic", "verification"]
          }
        },
        required: ["prompt", "focus_area"]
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
        },
        required: ["final_answer", "confidence_score", "reasoning"]
      }
    }
  }
];

async function callClaude(prompt) {
  const response = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-latest',
    max_tokens: 1000,
    messages: [{ role: 'user', content: prompt }]
  });
  return response.content[0].text;
}

async function callGPT(prompt) {
  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    max_tokens: 1000,
    messages: [{ role: 'user', content: prompt }]
  });
  return response.choices[0].message.content;
}

export async function POST(request) {
  try {
    const { prompt } = await request.json();

    if (!prompt) {
      return Response.json({ error: 'Prompt is required' }, { status: 400 });
    }

    const conversationLog = [];

    // Initial Theseus orchestration
    let messages = [
      { role: "system", content: THESEUS_SYSTEM_PROMPT },
      { role: "user", content: `Help the user with: ${prompt}` }
    ];

    let maxIterations = 10; // Prevent infinite loops
    let iterations = 0;

    while (iterations < maxIterations) {
      iterations++;

      const theseusResponse = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: messages,
        tools: theseusTools,
        tool_choice: "auto"
      });

      const message = theseusResponse.choices[0].message;
      messages.push(message);

      if (!message.tool_calls) {
        // No tool calls, Theseus is providing direct response
        break;
      }

      // Process tool calls
      const toolResults = [];
      for (const toolCall of message.tool_calls) {
        const { name, arguments: args } = toolCall.function;
        const parsedArgs = JSON.parse(args);

        let result;

        if (name === "ask_claude") {
          result = await callClaude(parsedArgs.prompt);
          conversationLog.push({
            agent: "Claude",
            focus: parsedArgs.focus_area,
            prompt: parsedArgs.prompt,
            response: result
          });

        } else if (name === "ask_gpt") {
          result = await callGPT(parsedArgs.prompt);
          conversationLog.push({
            agent: "GPT-4",
            focus: parsedArgs.focus_area,
            prompt: parsedArgs.prompt,
            response: result
          });

        } else if (name === "conversation_complete") {
          return Response.json({
            conversation: conversationLog,
            synthesis: parsedArgs.final_answer,
            confidence: parsedArgs.confidence_score,
            reasoning: parsedArgs.reasoning,
            iterations: iterations
          });
        }

        // Add tool result to messages for next iteration
        messages.push({
          role: "tool",
          content: result,
          tool_call_id: toolCall.id
        });
      }
    }

    // Fallback if max iterations reached
    return Response.json({
      conversation: conversationLog,
      synthesis: "Conversation reached maximum iterations without completion.",
      confidence: 0.5,
      reasoning: "Process terminated due to iteration limit",
      iterations: iterations
    });

  } catch (error) {
    console.error('Theseus API Error:', error);
    return Response.json(
      { error: 'Failed to process orchestrated request', details: error.message },
      { status: 500 }
    );
  }
}