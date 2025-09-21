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

async function callClaude(prompt, images = []) {
  const response = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-latest',
    max_tokens: 1000,
    messages: [{
      role: 'user',
      content: images.length > 0 ? [
        { type: 'text', text: prompt },
        ...images.map(img => ({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mimeType,
            data: img.data
          }
        }))
      ] : prompt
    }]
  });
  return response.content[0].text;
}

async function callGPT(prompt, images = []) {
  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    max_tokens: 1000,
    messages: [{
      role: 'user',
      content: images.length > 0 ? [
        { type: 'text', text: prompt },
        ...images.map(img => ({
          type: 'image_url',
          image_url: { url: img.dataUrl }
        }))
      ] : prompt
    }]
  });
  return response.choices[0].message.content;
}

function sendEvent(controller, eventData) {
  const data = `data: ${JSON.stringify(eventData)}\n\n`;
  controller.enqueue(new TextEncoder().encode(data));
  // Force flush to ensure immediate delivery
}

export async function POST(request) {
  try {
    const { prompt, images = [] } = await request.json();

    if (!prompt) {
      return Response.json({ error: 'Prompt is required' }, { status: 400 });
    }

    const stream = new ReadableStream({
      async start(controller) {
        try {
          const conversationLog = [];

          // Initial status
          sendEvent(controller, {
            type: 'status',
            message: '🧠 Theseus: Analyzing your request...',
            status: 'analyzing'
          });

          // Initial Theseus orchestration
          let messages = [
            { role: "system", content: THESEUS_SYSTEM_PROMPT },
            { role: "user", content: `Help the user with: ${prompt}` }
          ];

          let maxIterations = 10;
          let iterations = 0;

          while (iterations < maxIterations) {
            iterations++;

            sendEvent(controller, {
              type: 'status',
              message: `🧠 Theseus: Planning collaboration strategy (round ${iterations})...`,
              status: 'planning'
            });

            // Small delay to ensure streaming works
            await new Promise(resolve => setTimeout(resolve, 100));

            const theseusResponse = await openai.chat.completions.create({
              model: "gpt-4o-mini",
              messages: messages,
              tools: theseusTools,
              tool_choice: "auto"
            });

            const message = theseusResponse.choices[0].message;
            messages.push(message);

            if (!message.tool_calls) {
              sendEvent(controller, {
                type: 'status',
                message: '✅ Theseus: Orchestration complete',
                status: 'complete'
              });
              break;
            }

            // Process tool calls
            for (const toolCall of message.tool_calls) {
              const { name, arguments: args } = toolCall.function;
              const parsedArgs = JSON.parse(args);

              let result;

              if (name === "ask_claude") {
                sendEvent(controller, {
                  type: 'status',
                  message: `🔵 Asking Claude to provide ${parsedArgs.focus_area} insights...`,
                  status: 'asking_claude'
                });

                // Small delay to ensure streaming works
                await new Promise(resolve => setTimeout(resolve, 100));

                sendEvent(controller, {
                  type: 'prompt',
                  agent: 'Claude',
                  focus: parsedArgs.focus_area,
                  prompt: parsedArgs.prompt
                });

                result = await callClaude(parsedArgs.prompt, images);

                const claudeEntry = {
                  agent: "Claude",
                  focus: parsedArgs.focus_area,
                  prompt: parsedArgs.prompt,
                  response: result
                };

                conversationLog.push(claudeEntry);

                sendEvent(controller, {
                  type: 'response',
                  ...claudeEntry
                });

              } else if (name === "ask_gpt") {
                sendEvent(controller, {
                  type: 'status',
                  message: `🟡 Asking GPT-4 to provide ${parsedArgs.focus_area} analysis...`,
                  status: 'asking_gpt'
                });

                // Small delay to ensure streaming works
                await new Promise(resolve => setTimeout(resolve, 100));

                sendEvent(controller, {
                  type: 'prompt',
                  agent: 'GPT-4',
                  focus: parsedArgs.focus_area,
                  prompt: parsedArgs.prompt
                });

                result = await callGPT(parsedArgs.prompt, images);

                const gptEntry = {
                  agent: "GPT-4",
                  focus: parsedArgs.focus_area,
                  prompt: parsedArgs.prompt,
                  response: result
                };

                conversationLog.push(gptEntry);

                sendEvent(controller, {
                  type: 'response',
                  ...gptEntry
                });

              } else if (name === "conversation_complete") {
                sendEvent(controller, {
                  type: 'status',
                  message: '✅ Theseus: Creating final synthesis...',
                  status: 'synthesizing'
                });

                sendEvent(controller, {
                  type: 'complete',
                  conversation: conversationLog,
                  synthesis: parsedArgs.final_answer,
                  confidence: parsedArgs.confidence_score,
                  reasoning: parsedArgs.reasoning,
                  iterations: iterations
                });

                controller.close();
                return;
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
          sendEvent(controller, {
            type: 'complete',
            conversation: conversationLog,
            synthesis: "Conversation reached maximum iterations without completion.",
            confidence: 0.5,
            reasoning: "Process terminated due to iteration limit",
            iterations: iterations
          });

          controller.close();

        } catch (error) {
          console.error('Streaming Error:', error);
          sendEvent(controller, {
            type: 'error',
            error: 'Failed to process orchestrated request',
            details: error.message
          });
          controller.close();
        }
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no', // Disable nginx buffering
        'Transfer-Encoding': 'chunked',
      },
    });

  } catch (error) {
    console.error('Stream Setup Error:', error);
    return Response.json(
      { error: 'Failed to setup stream', details: error.message },
      { status: 500 }
    );
  }
}