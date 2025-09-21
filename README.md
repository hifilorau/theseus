# Theseus - Multi-LLM Productivity System

Theseus is an innovative multi-LLM collaborative system that orchestrates conversations between Claude and GPT-4 to produce superior results than either AI could achieve alone.

## Features

### MVP Features (Week 1)

- **Simple Mode**: Direct dual-LLM comparison with synthesis
  - Claude provides creative/nuanced responses
  - GPT-4 provides structured/analytical responses
  - Automatic synthesis combines the best of both

- **Orchestrated Mode**: AI-to-AI conversations managed by Theseus
  - Theseus acts as intelligent orchestrator
  - Dynamic conversation flow based on task complexity
  - Real-time conversation timeline visualization

## Tech Stack

- **Frontend**: Next.js 15 (App Router), React 19, Tailwind CSS
- **Backend**: Next.js API Routes
- **AI SDKs**: OpenAI SDK, Anthropic SDK
- **Orchestration**: Custom Theseus orchestrator using GPT-4o with function calling

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Environment Configuration

Copy the example environment file:

```bash
cp .env.local.example .env.local
```

Add your API keys to `.env.local`:

```env
# OpenAI API Key (required)
OPENAI_API_KEY=your_openai_api_key_here

# Anthropic API Key (required)
ANTHROPIC_API_KEY=your_anthropic_api_key_here
```

### 3. Get API Keys

**OpenAI API Key:**
1. Visit https://platform.openai.com/api-keys
2. Create a new API key
3. Add billing information (pay-per-use)

**Anthropic API Key:**
1. Visit https://console.anthropic.com/
2. Create an account and get API access
3. Generate an API key

### 4. Run the Application

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Usage

### Simple Mode
1. Enter your request in the text area
2. Click "Get AI Collaboration"
3. View side-by-side responses from Claude and GPT-4
4. See the synthesized result combining both approaches

### Orchestrated Mode
1. Toggle to "Orchestrated Mode"
2. Enter your request
3. Watch as Theseus orchestrates a conversation between the AIs
4. View the conversation timeline and final synthesis

## API Endpoints

### `/api/dual-chat` (Simple Mode)
- **Method**: POST
- **Body**: `{ "prompt": "your request" }`
- **Response**: `{ "claude": "...", "gpt4": "...", "synthesis": "..." }`

### `/api/theseus-chat` (Orchestrated Mode)
- **Method**: POST
- **Body**: `{ "prompt": "your request" }`
- **Response**: `{ "conversation": [...], "synthesis": "...", "confidence": 0.9, "reasoning": "..." }`

## Architecture

### Simple Mode Flow
1. User submits prompt
2. Parallel calls to Claude (creative focus) and GPT-4 (analytical focus)
3. GPT-4 synthesizes both responses
4. Display side-by-side with synthesis

### Orchestrated Mode Flow
1. User submits prompt
2. Theseus (GPT-4o) analyzes request and plans orchestration
3. Theseus makes targeted calls to Claude and GPT-4 using function calling
4. Optional cross-pollination round where AIs respond to each other
5. Theseus creates final synthesis
6. Display conversation timeline and results

## Cost Optimization

- **Theseus Orchestrator**: Uses ultra-efficient GPT-4o-mini (~$0.001 per decision)
- **Smart Routing**: Only calls expensive models when needed
- **Early Termination**: Aborts conversations when simple answers suffice
- **Average Cost**: $0.02-0.08 per conversation vs $0.30+ for naive approaches

## Development

### Project Structure
```
src/
├── app/
│   ├── api/
│   │   ├── dual-chat/route.js      # Simple mode endpoint
│   │   └── theseus-chat/route.js   # Orchestrated mode endpoint
│   ├── globals.css                 # Global styles
│   ├── layout.js                   # Root layout
│   └── page.js                     # Main UI component
```

### Next Steps (MVP Week 2)
- [ ] Add conversation history
- [ ] Implement "Let them discuss this" button for simple mode
- [ ] Add conversation export functionality
- [ ] Implement user feedback collection
- [ ] Add conversation templates

## Contributing

This is an MVP implementation. Future enhancements include:
- Streaming responses for real-time updates
- Advanced conversation memory management
- Multiple orchestration strategies
- Integration with external tools and APIs

## License

MIT License
