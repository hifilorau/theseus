import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

async function callClaude(prompt, images = [], conversationHistory = [], controller = null) {
  const messages = [
    ...conversationHistory,
    {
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

async function callGPT(prompt, images = [], conversationHistory = [], controller = null) {
  const messages = [
    ...conversationHistory,
    {
      role: 'user',
      content: images.length > 0 ? [
        { type: 'text', text: prompt },
        ...images.map(img => ({
          type: 'image_url',
          image_url: { url: img.dataUrl }
        }))
      ] : prompt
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
          const discussionLog = [];
          const conversationHistory = []; // For maintaining context
          let currentRound = 1;
          let maxRounds = 8; // Allow up to 8 rounds
          let currentAgent = "Claude"; // Who goes next

          // Initial status
          sendEvent(controller, {
            type: 'status',
            message: '💬 Starting AI Discussion...',
            status: 'starting'
          });

          // Round 1: Claude makes the opening observation
          sendEvent(controller, {
            type: 'status',
            message: '🔵 Claude: Making initial observation...',
            status: 'claude_thinking'
          });

          // Small delay to ensure streaming works
          await new Promise(resolve => setTimeout(resolve, 100));

          const claudeOpening = await callClaude(
            `You're about to discuss this with GPT-4. Jump right in with your take - what's your angle? What do you see that might be overlooked? Be direct and analytical, not polite. Request: ${prompt}`,
            images,
            [],
            controller
          );

          const claudeEntry1 = {
            agent: "Claude",
            round: 1,
            content: claudeOpening,
            timestamp: new Date()
          };

          discussionLog.push(claudeEntry1);
          conversationHistory.push({ role: 'assistant', content: claudeOpening });

          sendEvent(controller, {
            type: 'discussion_message',
            ...claudeEntry1
          });

          // Round 2: GPT-4 responds to Claude's opening
          sendEvent(controller, {
            type: 'status',
            message: '🟡 GPT-4: Responding to Claude\'s observations...',
            status: 'gpt_thinking'
          });

          // Small delay to ensure streaming works
          await new Promise(resolve => setTimeout(resolve, 100));

          const gptResponse1 = await callGPT(
            `Claude just said: "${claudeOpening}"

Respond directly. Do you agree? Disagree? What's Claude missing? Challenge their assumptions or find the holes in their logic. Don't thank them - just engage with the ideas. Original request: ${prompt}`,
            images,
            [],
            controller
          );

          const gptEntry1 = {
            agent: "GPT-4",
            round: 2,
            content: gptResponse1,
            timestamp: new Date()
          };

          discussionLog.push(gptEntry1);
          conversationHistory.push({ role: 'user', content: gptResponse1 });

          sendEvent(controller, {
            type: 'discussion_message',
            ...gptEntry1
          });

          // Round 3: Claude builds on GPT-4's response
          sendEvent(controller, {
            type: 'status',
            message: '🔵 Claude: Building on GPT-4\'s insights...',
            status: 'claude_thinking'
          });

          // Small delay to ensure streaming works
          await new Promise(resolve => setTimeout(resolve, 100));

          const claudeResponse2 = await callClaude(
            `GPT-4 just responded: "${gptResponse1}"

Push back or dig deeper. What did they get right? What did they miss? Don't be diplomatic - be intellectually honest. If you disagree, say so. If they have a point, acknowledge it and build on it. Original request: ${prompt}`,
            images,
            conversationHistory,
            controller
          );

          const claudeEntry2 = {
            agent: "Claude",
            round: 3,
            content: claudeResponse2,
            timestamp: new Date()
          };

          discussionLog.push(claudeEntry2);
          conversationHistory.push({ role: 'assistant', content: claudeResponse2 });

          sendEvent(controller, {
            type: 'discussion_message',
            ...claudeEntry2
          });

          // Round 4: GPT-4 provides final thoughts
          sendEvent(controller, {
            type: 'status',
            message: '🟡 GPT-4: Adding final thoughts...',
            status: 'gpt_thinking'
          });

          // Small delay to ensure streaming works
          await new Promise(resolve => setTimeout(resolve, 100));

          const gptFinal = await callGPT(
            `Claude just said: "${claudeResponse2}"

One more round. What's your final take? Where do you two actually converge or diverge? Cut through any remaining issues. Don't summarize pleasantly - make your final argument. Original request: ${prompt}`,
            images,
            [],
            controller
          );

          const gptEntry2 = {
            agent: "GPT-4",
            round: 4,
            content: gptFinal,
            timestamp: new Date()
          };

          discussionLog.push(gptEntry2);

          sendEvent(controller, {
            type: 'discussion_message',
            ...gptEntry2
          });

          // Final synthesis
          sendEvent(controller, {
            type: 'status',
            message: '✨ Creating synthesis from discussion...',
            status: 'synthesizing'
          });

          // Small delay to ensure streaming works
          await new Promise(resolve => setTimeout(resolve, 100));

          const discussionSummary = discussionLog.map(entry =>
            `${entry.agent}: ${entry.content}`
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
            totalRounds: 4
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