import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const THESEUS_FOLLOWUP_PROMPT = `You are Theseus, an AI orchestrator who has just completed a collaborative conversation between Claude and GPT-4. The user is now providing feedback or asking for revisions to the previous work.

Your job:
1. Understand what the user wants to change or improve
2. Decide whether this requires input from Claude, GPT-4, or both
3. Make targeted requests to the appropriate AI(s) for revisions
4. Synthesize any new responses with the previous work
5. Provide a helpful response that addresses the user's feedback

Keep responses focused and build upon the previous conversation context.

Previous conversation context:
{conversationContext}

Previous synthesis:
{previousSynthesis}`;

const followupTools = [
  {
    type: "function",
    function: {
      name: "ask_claude_revision",
      description: "Ask Claude to revise or expand on previous work",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          focus_area: {
            type: "string",
            enum: ["creative", "analytical", "critical_thinking", "synthesis", "revision"]
          }
        },
        required: ["prompt", "focus_area"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "ask_gpt_revision",
      description: "Ask GPT-4 to revise or expand on previous work",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          focus_area: {
            type: "string",
            enum: ["structured", "factual", "systematic", "verification", "revision"]
          }
        },
        required: ["prompt", "focus_area"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "provide_response",
      description: "Provide a direct response to the user's feedback",
      parameters: {
        type: "object",
        properties: {
          response: { type: "string" },
          reasoning: { type: "string" }
        },
        required: ["response", "reasoning"]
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
    const {
      message,
      conversationHistory = [],
      previousSynthesis = "",
      mode = "simple"
    } = await request.json();

    if (!message) {
      return Response.json({ error: 'Message is required' }, { status: 400 });
    }

    // For simple mode, just use GPT-4o for quick responses
    if (mode === "simple") {
      const contextPrompt = `You are helping a user refine their previous AI collaboration result.

Previous result:
${previousSynthesis}

User feedback: ${message}

Please provide a helpful response that addresses their feedback. You can suggest improvements, clarifications, or revisions based on their request.`;

      const response = await openai.chat.completions.create({
        model: 'gpt-4o',
        max_tokens: 1000,
        messages: [{ role: 'user', content: contextPrompt }]
      });

      return Response.json({
        response: response.choices[0].message.content,
        type: 'direct_response'
      });
    }

    // For orchestrated mode, use Theseus to decide what to do
    const conversationContext = conversationHistory.map(entry =>
      `${entry.agent} (${entry.focus}): ${entry.response}`
    ).join('\n\n');

    const theseusPrompt = THESEUS_FOLLOWUP_PROMPT
      .replace('{conversationContext}', conversationContext)
      .replace('{previousSynthesis}', previousSynthesis);

    const theseusResponse = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: theseusPrompt },
        { role: "user", content: `User feedback: ${message}` }
      ],
      tools: followupTools,
      tool_choice: "auto"
    });

    const message_response = theseusResponse.choices[0].message;

    if (!message_response.tool_calls) {
      // Theseus provided a direct response
      return Response.json({
        response: message_response.content,
        type: 'direct_response'
      });
    }

    // Process tool calls
    const revisions = [];
    for (const toolCall of message_response.tool_calls) {
      const { name, arguments: args } = toolCall.function;
      const parsedArgs = JSON.parse(args);

      if (name === "ask_claude_revision") {
        const claudeResponse = await callClaude(parsedArgs.prompt);
        revisions.push({
          agent: "Claude",
          focus: parsedArgs.focus_area,
          prompt: parsedArgs.prompt,
          response: claudeResponse
        });

      } else if (name === "ask_gpt_revision") {
        const gptResponse = await callGPT(parsedArgs.prompt);
        revisions.push({
          agent: "GPT-4",
          focus: parsedArgs.focus_area,
          prompt: parsedArgs.prompt,
          response: gptResponse
        });

      } else if (name === "provide_response") {
        return Response.json({
          response: parsedArgs.response,
          reasoning: parsedArgs.reasoning,
          type: 'direct_response'
        });
      }
    }

    // If we have revisions, synthesize them
    if (revisions.length > 0) {
      const revisionText = revisions.map(r =>
        `${r.agent} revision (${r.focus}): ${r.response}`
      ).join('\n\n');

      const synthesisPrompt = `Based on the user's feedback: "${message}"

Here are the AI revisions:
${revisionText}

Please create an updated response that incorporates these revisions and addresses the user's feedback effectively.`;

      const synthesisResponse = await openai.chat.completions.create({
        model: 'gpt-4o',
        max_tokens: 1000,
        messages: [{ role: 'user', content: synthesisPrompt }]
      });

      return Response.json({
        response: synthesisResponse.choices[0].message.content,
        revisions: revisions,
        type: 'orchestrated_revision'
      });
    }

    return Response.json({
      response: "I understand your feedback, but I'm not sure how to best address it. Could you be more specific about what you'd like me to change or improve?",
      type: 'clarification_request'
    });

  } catch (error) {
    console.error('Conversation Chat Error:', error);
    return Response.json(
      { error: 'Failed to process conversation chat', details: error.message },
      { status: 500 }
    );
  }
}