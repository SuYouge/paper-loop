# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Paper Analysis Agent Loop V3 - An AI-powered academic paper analysis system using a 4-layer agent architecture with LangGraph, Gradio UI, and Langfuse prompt management.

## Architecture

The system uses a **flat 4-layer agent architecture** implemented with LangGraph:

```
Layer 1: Extractor (sequential)
     ↓
Layer 2: Domain | Motivation | Method (parallel execution)
     ↓
Layer 3: Innovation | Critical (parallel execution)
     ↓
Layer 4: Reporter (sequential)
```

### Key Components

- **main.py** - Gradio UI entry point (`PaperAnalysisUI` class), launches web interface on port 7862
- **orchestrator.py** - LangGraph workflow definition (`FlatOrchestrator` class), manages the 4-layer agent flow
- **docling_perception.py** - PDF parsing using Docling library with image indexing/tracking (`DoclingPerceptionLayer` class)
- **prompt_manager.py** - Langfuse integration for dynamic prompt management (`PromptManager` class)
- **common.py** - Shared imports, configuration constants, and type definitions

### State Flow

The `AnalysisState` TypedDict (defined in `orchestrator.py:7`) tracks the workflow state through all layers:
- `paper_text` / `paper_hash` - Input text and cache identifier
- `extraction` - Layer 1 output (basic info extraction)
- `domain_analysis` / `motivation_analysis` / `method_analysis` - Layer 2 parallel outputs
- `innovation_evaluation` / `critical_evaluation` - Layer 3 parallel outputs
- `final_report` - Layer 4 output

### Image Indexing System

`docling_perception.py` implements a status-tracking system for images:
- States: NOT_INDEXED → INDEXING → INDEXED → REFERENCED → IN_CONTEXT
- Images are extracted during PDF parsing and tracked with `ImageReference` dataclass
- Status is displayed in the Gradio UI as Markdown with emoji indicators

## Environment Configuration

The application requires a `.env` file with these variables:

```bash
# LLM API (SiliconFlow / OpenAI-compatible)
OPENAI_API_KEY=sk-...
OPENAI_API_BASE=https://api.siliconflow.cn/v1
MODEL_NAME=Pro/deepseek-ai/DeepSeek-V3.2
LLM_TEMPERATURE=0.7

# Langfuse (prompt management & tracing)
LANGFUSE_PUBLIC_KEY=pk-lf-...
LANGFUSE_SECRET_KEY=sk-lf-...
LANGFUSE_BASE_URL=http://localhost:3000
```

## Common Commands

### Run the Application

```bash
# Activate virtual environment and run the Gradio UI
source .venv/bin/activate
python main.py
```

The UI will be available at `http://localhost:7862`

### Test Individual Components

```bash
# Test the orchestrator (runs demo with mock paper data)
python orchestrator.py

# Test Docling PDF parsing (processes PDFs in ./resource/)
python docling_perception.py

# Test prompt manager (fetches prompts from Langfuse)
python prompt_manager.py
```

## Prompt Management

Prompts are fetched dynamically from Langfuse. The `PromptManager` looks for prompts in the folder `paper-loop/` with these names:
- `system` - System role definition (cache anchor)
- `extractor` - Layer 1 task
- `domain`, `motivation`, `method` - Layer 2 tasks
- `innovation`, `critical` - Layer 3 tasks
- `reporter` - Layer 4 task

If Langfuse is unavailable, `prompt_manager.py:32` provides default prompts.

## Key Implementation Details

### Context Cache Optimization

The `_execute_task` method in `orchestrator.py:64` implements a prefix caching strategy:
1. System prompt (fixed) - goes first for cache hit
2. Paper text (large, fixed) - cached prefix
3. Task instruction (dynamic) - varies per node, placed last

### JSON Output Handling

All LLM calls expect JSON output via `model_kwargs={"response_format": {"type": "json_object"}}`. The response parsing handles markdown code blocks at `orchestrator.py:89`.

### Parallel Execution

Layer 2 nodes (domain, motivation, method) and Layer 3 nodes (innovation, critical) execute in parallel. The graph edges are defined in `_build_graph()` at `orchestrator.py:136`.

## Development Notes

- Uses `langgraph.checkpoint.memory.MemorySaver` for state persistence during execution
- Langfuse callbacks are attached to track executions: see `orchestrator.py:172`
- Image thumbnails are base64-encoded PNGs for display in Gradio
- The `meditation.md` file contains the analytical framework/questions used to guide the analysis
