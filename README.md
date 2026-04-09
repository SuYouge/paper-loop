# Paper Loop

An AI-powered academic paper analysis system using a 4-layer agent architecture with LangGraph, Gradio UI, and Langfuse prompt management.

👽 vibe coding 真厉害啊， 要调整的地方还很多。 欢迎使用我的邀请码注册[硅基流动](https://cloud.siliconflow.cn/i/hHfvZ8aK)。

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Paper Analysis System                             │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────────┐                                                        │
│  │   Gradio UI     │  main.py: PaperAnalysisUI                              │
│  │  (Port 7862)    │                                                        │
│  └────────┬────────┘                                                        │
│           │                                                                 │
│           ▼                                                                 │
│  ┌─────────────────┐                                                        │
│  │  LangGraph      │  orchestrator.py: FlatOrchestrator                     │
│  │   Workflow      │                                                        │
│  └────────┬────────┘                                                        │
│           │                                                                 │
│           ▼                                                                 │
│  ╔═══════════════════════════════════════════════════════════════════════╗  │
│  ║                    4-Layer Agent Architecture                         ║  │
│  ╠═══════════════════════════════════════════════════════════════════════╣  │
│  ║                                                                       ║  │
│  ║  ┌─────────────────┐                                                  ║  │
│  ║  │  Layer 1:       │  Extractor (Sequential)                          ║  │
│  ║  │  EXTRACTOR      │  → Basic info extraction                         ║  │
│  ║  │  (Sequential)   │                                                  ║  │
│  ║  └────────┬────────┘                                                  ║  │
│  ║           │                                                           ║  │
│  ║           ▼                                                           ║  │
│  ║  ┌─────────────────┬─────────────────┬─────────────────┐              ║  │
│  ║  │  Layer 2:       │  Layer 2:       │  Layer 2:       │              ║  │
│  ║  │  DOMAIN         │  MOTIVATION     │  METHOD         │              ║  │
│  ║  │  (Parallel)     │  (Parallel)     │  (Parallel)     │              ║  │
│  ║  │                 │                 │                 │              ║  │
│  ║  │  → Domain       │  → Research     │  → Methodology  │              ║  │
│  ║  │    analysis     │    motivation   │    analysis     │              ║  │
│  ║  └────────┬────────┴────────┬────────┴────────┬────────┘              ║  │
│  ║           │                 │                 │                       ║  │
│  ║           └─────────────────┼─────────────────┘                       ║  │
│  ║                             ▼                                         ║  │
│  ║  ┌─────────────────┬─────────────────┐                                ║  │
│  ║  │  Layer 3:       │  Layer 3:       │                                ║  │
│  ║  │  INNOVATION     │  CRITICAL       │                                ║  │
│  ║  │  (Parallel)     │  (Parallel)     │                                ║  │
│  ║  │                 │                 │                                ║  │
│  ║  │  → Innovation   │  → Critical     │                                ║  │
│  ║  │    evaluation   │    evaluation   │                                ║  │
│  ║  └────────┬────────┴────────┬────────┘                                ║  │
│  ║           │                 │                                         ║  │
│  ║           └─────────────────┼──────────────────┐                      ║  │
│  ║                             ▼                  ▼                      ║  │
│  ║  ┌─────────────────┐                                                  ║  │
│  ║  │  Layer 4:       │  Reporter (Sequential)                           ║  │
│  ║  │  REPORTER       │  → Final report generation                       ║  │
│  ║  │  (Sequential)   │                                                  ║  │
│  ║  └─────────────────┘                                                  ║  │
│  ║                                                                       ║  │
│  ╚═══════════════════════════════════════════════════════════════════════╝  │
│           │                                                                 │
│           ▼                                                                 │
│  ┌─────────────────┬─────────────────┬─────────────────┐                    │
│  │  Docling        │  Langfuse       │  LLM API        │                    │
│  │  Perception     │  Prompt Manager │  (SiliconFlow)  │                    │
│  │                 │                 │                 │                    │
│  │  PDF parsing    │  Dynamic        │  DeepSeek-V3.2  │                    │
│  │  Image indexing │  prompt fetch   │  JSON output    │                    │
│  └─────────────────┴─────────────────┴─────────────────┘                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## State Flow

```
Input: paper_text + paper_hash
    │
    ▼
┌──────────────────────────────────────────────────────────────┐
│  AnalysisState (TypedDict)                                   │
├──────────────────────────────────────────────────────────────┤
│  [Layer 1] extraction        → Basic paper info              │
│  [Layer 2] domain_analysis   → Domain insights               │
│  [Layer 2] motivation_analysis → Research motivation         │
│  [Layer 2] method_analysis   → Methodology breakdown         │
│  [Layer 3] innovation_evaluation → Innovation assessment     │
│  [Layer 3] critical_evaluation   → Critical analysis         │
│  [Layer 4] final_report      → Comprehensive report          │
└──────────────────────────────────────────────────────────────┘
```

## Component Overview

| Component | File | Description |
|-----------|------|-------------|
| Gradio UI | `main.py` | Web interface on port 7862 |
| Orchestrator | `orchestrator.py` | LangGraph workflow manager |
| Perception | `perception.py` | PDF parsing & image indexing |
| Prompt Manager | `prompt.py` | Langfuse prompt management |
| Common | `common.py` | Shared imports & types |

## Image Indexing States

```
NOT_INDEXED ──► INDEXING ──► INDEXED ──► REFERENCED ──► IN_CONTEXT
```

## Quick Start

```bash
# Activate virtual environment and run
source .venv/bin/activate
python main.py

# Access UI at http://localhost:7862
```

## Environment Variables

```bash
# LLM API (SiliconFlow / OpenAI-compatible)
OPENAI_API_KEY=sk-...
OPENAI_API_BASE=https://api.siliconflow.cn/v1
MODEL_NAME=Pro/deepseek-ai/DeepSeek-V3.2

# Langfuse (prompt management & tracing)
LANGFUSE_PUBLIC_KEY=pk-lf-...
LANGFUSE_SECRET_KEY=sk-lf-...
LANGFUSE_BASE_URL=http://localhost:3000
```

## Langfuse Support

### Graph View
![Langgraph View](img/langgraph_view.png)

## Prompt Manager
![Prompt View](img/prompt.png)