import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

export async function POST(request) {
  try {
    const { prompt, images = [], csvs = [] } = await request.json();

    if (!prompt) {
      return Response.json({ error: 'Prompt is required' }, { status: 400 });
    }

    // Prepare content with CSV data
    let claudeContent = `Please provide a creative and nuanced response to this request. Focus on innovative ideas, creative angles, and thoughtful considerations. ${images.length > 0 ? 'Analyze the provided image(s) as part of your response.' : ''} Request: ${prompt}`;
    let gptContent = `Please provide a structured and analytical response to this request. Focus on systematic approaches, clear frameworks, and logical organization. ${images.length > 0 ? 'Analyze the provided image(s) as part of your response.' : ''} Request: ${prompt}`;

    // Add CSV data if provided
    if (csvs.length > 0) {
      const csvInfo = csvs.map(csv =>
        `\n\nCSV Data - ${csv.name} (${csv.rows} rows, ${csv.columns} columns):\n${csv.preview}`
      ).join('');
      claudeContent += csvInfo;
      gptContent += csvInfo;
    }

    // Call both APIs in parallel
    const [claudeResponse, gptResponse] = await Promise.all([
      // Claude call - focus on creative/nuanced approach
      anthropic.messages.create({
        model: 'claude-3-5-sonnet-latest',
        max_tokens: 1000,
        messages: [
          {
            role: 'user',
            content: images.length > 0 ? [
              {
                type: 'text',
                text: claudeContent
              },
              ...images.map(img => ({
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: img.mimeType,
                  data: img.data
                }
              }))
            ] : claudeContent
          }
        ]
      }),

      // GPT-4 call - focus on structured/analytical approach
      openai.chat.completions.create({
        model: 'gpt-4o',
        max_tokens: 1000,
        messages: [
          {
            role: 'user',
            content: images.length > 0 ? [
              {
                type: 'text',
                text: gptContent
              },
              ...images.map(img => ({
                type: 'image_url',
                image_url: { url: img.dataUrl }
              }))
            ] : gptContent
          }
        ]
      })
    ]);

    // Get the text content from responses
    const claudeText = claudeResponse.content[0].text;
    const gptText = gptResponse.choices[0].message.content;

    // Create synthesis using GPT-4 (cheaper for this task)
    const synthesisResponse = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 800,
      messages: [
        {
          role: 'user',
          content: `Please create a synthesis that combines the best aspects of these two AI responses to the user's request: "${prompt}"

Claude's response (creative/nuanced):
${claudeText}

GPT-4's response (structured/analytical):
${gptText}

Please create a comprehensive synthesis that:
1. Combines the creative insights from Claude with the structured approach from GPT-4
2. Provides a cohesive response that's better than either individual response
3. Maintains the strengths of both approaches while eliminating redundancy
4. Results in actionable guidance for the user`
        }
      ]
    });

    const synthesis = synthesisResponse.choices[0].message.content;

    return Response.json({
      claude: claudeText,
      gpt4: gptText,
      synthesis: synthesis
    });

  } catch (error) {
    console.error('API Error:', error);
    return Response.json(
      { error: 'Failed to process request', details: error.message },
      { status: 500 }
    );
  }
}