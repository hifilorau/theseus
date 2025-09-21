import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

async function callClaude(prompt, images = [], conversationHistory = [], controller = null, csvs = []) {
  let content = prompt;

  // Add CSV data to prompt if provided
  if (csvs.length > 0) {
    const csvInfo = csvs.map(csv =>
      `\n\nCSV Data - ${csv.name} (${csv.rows} rows, ${csv.columns} columns):\n${csv.preview}`
    ).join('');
    content = prompt + csvInfo;
  }

  const messages = [
    ...conversationHistory,
    {
      role: 'user',
      content: images.length > 0 ? [
        { type: 'text', text: content },
        ...images.map(img => ({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mimeType,
            data: img.data
          }
        }))
      ] : content
    }
  ];

  const response = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-latest',
    max_tokens: 1000,
    messages: messages,
    stream: controller ? true : false
  });

  if (controller) {
    let fullResponse = '';
    for await (const chunk of response) {
      if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
        fullResponse += chunk.delta.text;
        // Send streaming chunk to frontend
        sendEvent(controller, {
          type: 'streaming_chunk',
          agent: 'Claude',
          chunk: chunk.delta.text,
          accumulated: fullResponse
        });
      }
    }
    return fullResponse;
  } else {
    return response.content[0].text;
  }
}

async function callGPT(prompt, images = [], conversationHistory = [], controller = null, csvs = []) {
  let content = prompt;

  // Add CSV data to prompt if provided
  if (csvs.length > 0) {
    const csvInfo = csvs.map(csv =>
      `\n\nCSV Data - ${csv.name} (${csv.rows} rows, ${csv.columns} columns):\n${csv.preview}`
    ).join('');
    content = prompt + csvInfo;
  }

  const messages = [
    ...conversationHistory,
    {
      role: 'user',
      content: images.length > 0 ? [
        { type: 'text', text: content },
        ...images.map(img => ({
          type: 'image_url',
          image_url: { url: img.dataUrl }
        }))
      ] : content
    }
  ];

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    max_tokens: 1000,
    messages: messages,
    stream: controller ? true : false
  });

  if (controller) {
    let fullResponse = '';
    for await (const chunk of response) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        fullResponse += content;
        // Send streaming chunk to frontend
        sendEvent(controller, {
          type: 'streaming_chunk',
          agent: 'GPT-4',
          chunk: content,
          accumulated: fullResponse
        });
      }
    }
    return fullResponse;
  } else {
    return response.choices[0].message.content;
  }
}

async function askTheseus(discussionLog, originalPrompt) {
  const discussionSummary = discussionLog.map(entry =>
    `Round ${entry.round} - ${entry.agent}: ${entry.content}`
  ).join('\n\n');

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    max_tokens: 200,
    messages: [{
      role: 'user',
      content: `You are Theseus, moderating a debate between Claude and GPT-4 about: "${originalPrompt}"

Current discussion:
${discussionSummary}

Should this discussion continue or has it reached a natural conclusion? Respond with just:
- "CONTINUE" if they should keep debating (still unresolved tension, new angles emerging)
- "CONCLUDE" if they've reached a natural stopping point (convergence, exhausted angles, or circular)

Just one word.`
    }]
  });

  return response.choices[0].message.content.trim();
}

function sendEvent(controller, eventData) {
  const data = `data: ${JSON.stringify(eventData)}\n\n`;
  controller.enqueue(new TextEncoder().encode(data));
  // Force flush to ensure immediate delivery
}

export async function POST(request) {
  try {
    const { prompt, images = [], csvs = [] } = await request.json();

    if (!prompt) {
      return Response.json({ error: 'Prompt is required' }, { status: 400 });
    }

    const stream = new ReadableStream({
      async start(controller) {
        try {
          const discussionLog = [];
          const conversationHistory = [];
          let currentRound = 1;
          let maxRounds = 10; // Hard limit
          let currentAgent = "Claude";

          // Initial status
          sendEvent(controller, {
            type: 'status',
            message: '💬 Starting AI Discussion...',
            status: 'starting'
          });

          // Claude opens the discussion
          sendEvent(controller, {
            type: 'status',
            message: '🔵 Claude: Opening the discussion...',
            status: 'claude_thinking'
          });

          await new Promise(resolve => setTimeout(resolve, 100));

          let claudeOpening = await callClaude(
            `You're debating this with GPT-4. Jump in with your take - what's your angle? What might be overlooked? Be direct and analytical, not polite. Request: ${prompt}`,
            images,
            [],
            controller,
            csvs
          );

          let entry = {
            agent: "Claude",
            round: currentRound,
            content: claudeOpening,
            timestamp: new Date()
          };

          discussionLog.push(entry);
          conversationHistory.push({ role: 'assistant', content: claudeOpening });

          sendEvent(controller, {
            type: 'discussion_message',
            ...entry
          });

          currentRound++;
          currentAgent = "GPT-4";

          // Dynamic discussion loop
          while (currentRound <= maxRounds) {
            // Check if Theseus thinks we should continue
            if (currentRound > 2) { // Only start checking after round 2
              sendEvent(controller, {
                type: 'status',
                message: '🧠 Theseus: Evaluating discussion...',
                status: 'moderating'
              });

              const theseusDecision = await askTheseus(discussionLog, prompt);

              if (theseusDecision === "CONCLUDE") {
                sendEvent(controller, {
                  type: 'status',
                  message: '🧠 Theseus: Discussion has reached a natural conclusion',
                  status: 'concluding'
                });
                break;
              }
            }

            // Continue the discussion
            let response;
            let agentName;

            if (currentAgent === "GPT-4") {
              sendEvent(controller, {
                type: 'status',
                message: '🟡 GPT-4: Responding to Claude...',
                status: 'gpt_thinking'
              });

              await new Promise(resolve => setTimeout(resolve, 100));

              const lastClaude = discussionLog.filter(entry => entry.agent === "Claude").slice(-1)[0];
              response = await callGPT(
                `Claude just said: "${lastClaude.content}"

Respond directly. Do you agree? Disagree? What's Claude missing? Challenge their assumptions or find holes in their logic. Don't thank them - just engage with the ideas. Original request: ${prompt}`,
                images,
                [],
                controller,
                csvs
              );
              agentName = "GPT-4";
              currentAgent = "Claude";
            } else {
              sendEvent(controller, {
                type: 'status',
                message: '🔵 Claude: Responding to GPT-4...',
                status: 'claude_thinking'
              });

              await new Promise(resolve => setTimeout(resolve, 100));

              const lastGPT = discussionLog.filter(entry => entry.agent === "GPT-4").slice(-1)[0];
              response = await callClaude(
                `GPT-4 just said: "${lastGPT.content}"

Push back or dig deeper. What did they get right? What did they miss? Don't be diplomatic - be intellectually honest. If you disagree, say so. If they have a point, acknowledge it and build on it. Original request: ${prompt}`,
                images,
                conversationHistory,
                controller,
                csvs
              );
              agentName = "Claude";
              currentAgent = "GPT-4";
            }

            entry = {
              agent: agentName,
              round: currentRound,
              content: response,
              timestamp: new Date()
            };

            discussionLog.push(entry);

            if (agentName === "Claude") {
              conversationHistory.push({ role: 'assistant', content: response });
            } else {
              conversationHistory.push({ role: 'user', content: response });
            }

            sendEvent(controller, {
              type: 'discussion_message',
              ...entry
            });

            currentRound++;
          }

          // Final synthesis
          sendEvent(controller, {
            type: 'status',
            message: '✨ Creating synthesis from discussion...',
            status: 'synthesizing'
          });

          await new Promise(resolve => setTimeout(resolve, 100));

          const discussionSummary = discussionLog.map(entry =>
            `Round ${entry.round} - ${entry.agent}: ${entry.content}`
          ).join('\n\n');

          const synthesis = await callGPT(
            `Analyze this intellectual debate between Claude and GPT-4 about: "${prompt}"

Discussion transcript:
${discussionSummary}

Synthesize their debate:
1. Where did they agree? Where did they fundamentally disagree?
2. What were the strongest arguments from each side?
3. What insights emerged from their back-and-forth that neither would have reached alone?
4. What's the most compelling path forward based on their discussion?
5. What questions or tensions remain unresolved?

Skip the diplomatic summary - give me the intellectual substance.`,
            [],
            []
          );

          sendEvent(controller, {
            type: 'complete',
            discussion: discussionLog,
            synthesis: synthesis,
            totalRounds: currentRound - 1
          });

          controller.close();

        } catch (error) {
          console.error('Discussion Stream Error:', error);
          sendEvent(controller, {
            type: 'error',
            error: 'Failed to process discussion',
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
    console.error('Discussion Setup Error:', error);
    return Response.json(
      { error: 'Failed to setup discussion stream', details: error.message },
      { status: 500 }
    );
  }
}