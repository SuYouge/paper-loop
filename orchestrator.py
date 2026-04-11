from typing import Dict, List, Any, TypedDict, Annotated, Optional
from prompt import PromptManager
from perception import ImageReference, TableReference
import operator
import time
from datetime import datetime
import os
from langchain_core.runnables import RunnableConfig
from langgraph.graph import StateGraph, END
from langgraph.checkpoint.memory import MemorySaver
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage
from langfuse.langchain import CallbackHandler
from common import LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL
import json
import os


# ============== 状态定义 ==============
class AnalysisState(TypedDict):
    """扁平化分析状态"""
    # 输入
    paper_text: str
    paper_hash: str  # 用于 Context Cache
    elements: List[Dict]
    images: List[ImageReference]  # 带索引状态的图片列表
    tables: List[TableReference]  # 表格引用列表
    table_markdown: str  # 表格索引状态 Markdown 展示
    table_analysis: Dict[str, Any]  # 表格分析结果

    # Layer 1: 信息提取 (Extractor)
    extraction: Dict[str, Any]

    # Layer 2: 并行分析 (Analyzers) - 同时执行，互不依赖
    domain_analysis: Dict[str, Any]      # 领域 + 学术谱系
    motivation_analysis: Dict[str, Any]  # 动机 + 问题
    method_analysis: Dict[str, Any]      # 方法 + 实验

    # Layer 3: 综合评估 (Evaluators)
    innovation_evaluation: Dict[str, Any]  # 创新点评估
    critical_evaluation: Dict[str, Any]    # 批判性审查

    # 执行控制
    errors: Annotated[List[str], operator.add]
    execution_log: Annotated[List[Dict], operator.add]
    context_cache_id: Optional[str]  # Context Cache ID
    trace_id: Optional[str]

    # 输出
    final_report: Optional[str]
    image_markdown: str  # 图片索引状态 Markdown 展示


class FlatOrchestrator:
    """
    集成了 Langfuse 提示词管理的 4 层 Agent 架构
    """

    def __init__(self, lf_public_key: str, lf_secret_key: str, lf_host: str):
        # 1. 初始化 LLM (硅基流动)
        self.llm = ChatOpenAI(
            model=os.getenv("MODEL_NAME", "Pro/deepseek-ai/DeepSeek-V3.2"),
            openai_api_key=os.getenv("OPENAI_API_KEY", ""),
            openai_api_base=os.getenv("OPENAI_API_BASE", "https://api.siliconflow.com/v1"),
            temperature=os.getenv("LLM_TEMPERATURE", 0.7),
            model_kwargs={"response_format": {"type": "json_object"}}
        )

        # 2. 初始化 Langfuse 提示词管理器
        self.prompt_manager = PromptManager(
            public_key=lf_public_key,
            secret_key=lf_secret_key,
            host=lf_host
        )
        # 3. 初始化 Langfuse 追踪处理器
        self.langfuse_handler = CallbackHandler()

        self.graph = self._build_graph()

    async def _execute_task(self, state: AnalysisState, task_id: str,  config: RunnableConfig) -> Dict:
        """
        核心工具方法：结合 Langfuse 动态提示词与前缀缓存优化
        """
        # A. 固定的角色设定 (Cache Anchor 1)
        system_prompt = self.prompt_manager.get_prompt("system")  # 获取系统角色设定，放在最前面以利用前缀缓存

        # B. 固定的上下文 (Cache Anchor 2 - 最大的缓存块)
        context_prompt = f"【论文全文开始】\n\n{state['paper_text']}\n\n【论文全文结束】"

        # C. 动态的任务指令 (从 Langfuse 获取，放在消息末尾以防破坏前缀缓存)
        instruction = self.prompt_manager.get_prompt(task_id)
        task_prompt = f"当前分析任务指令：{instruction}\n\n请提取相关信息并按要求输出 JSON 对象。"

        messages = [
            SystemMessage(content=system_prompt),
            HumanMessage(content=context_prompt),
            HumanMessage(content=task_prompt)
        ]

        try:
            response = await self.llm.ainvoke(messages, config=config)
            content = response.content.strip()

            # JSON 提取逻辑
            if "```json" in content:
                content = content.split("```json")[1].split("```")[0]

            data = json.loads(content)
            return {"success": True, "data": data}
        except Exception as e:
            return {"success": False, "error": f"节点 {task_id} 失败: {str(e)}"}

    # --- 节点定义 (逻辑保持一致) ---

    async def extractor_node(self, state: AnalysisState, config: RunnableConfig):
        res = await self._execute_task(state, "extractor", config)
        if res["success"]:
            return {
                "extraction": res["data"],
                "execution_log": [{"node": "extractor", "status": "success"}]
            }
        return {"errors": [res["error"]]}

    async def domain_analyzer_node(self, state: AnalysisState, config: RunnableConfig):
        res = await self._execute_task(state, "domain", config)
        return {"domain_analysis": res.get("data", {}), "execution_log": [{"node": "domain", "status": "done"}]}

    async def motivation_analyzer_node(self, state: AnalysisState, config: RunnableConfig):
        res = await self._execute_task(state, "motivation", config)
        return {"motivation_analysis": res.get("data", {}), "execution_log": [{"node": "motivation", "status": "done"}]}

    async def method_analyzer_node(self, state: AnalysisState, config: RunnableConfig):
        res = await self._execute_task(state, "method", config)
        return {"method_analysis": res.get("data", {}), "execution_log": [{"node": "method", "status": "done"}]}

    async def table_analyzer_node(self, state: AnalysisState, config: RunnableConfig):
        res = await self._execute_task(state, "table", config)
        return {"table_analysis": res.get("data", {}), "execution_log": [{"node": "table", "status": "done"}]}

    async def innovation_evaluator_node(self, state: AnalysisState, config: RunnableConfig):
        res = await self._execute_task(state, "innovation", config)
        return {"innovation_evaluation": res.get("data", {}), "execution_log": [{"node": "innovation", "status": "done"}]}

    async def critical_evaluator_node(self, state: AnalysisState, config: RunnableConfig):
        res = await self._execute_task(state, "critical", config)
        return {"critical_evaluation": res.get("data", {}), "execution_log": [{"node": "critical", "status": "done"}]}

    async def reporter_node(self, state: AnalysisState, config: RunnableConfig):
        # 报告生成节点也可以从 Langfuse 获取模板
        report_instruction = self.prompt_manager.get_prompt("reporter")
        # 此处简化处理：直接拼接结果
        report = f"# 论文深度分析报告\n\n## 1. 基本信息\n{json.dumps(state['extraction'], indent=2, ensure_ascii=False)}"
        # 添加表格分析
        if state.get('table_analysis'):
            report += f"\n\n## 表格分析\n{json.dumps(state['table_analysis'], indent=2, ensure_ascii=False)}"
        # ... 拼接其余部分 ...
        return {"final_report": report, "execution_log": [{"node": "reporter", "status": "completed"}]}

    def _build_graph(self) -> StateGraph:
        workflow = StateGraph(AnalysisState)
        workflow.add_node("extractor", self.extractor_node)
        workflow.add_node("domain_analyzer", self.domain_analyzer_node)
        workflow.add_node("motivation_analyzer", self.motivation_analyzer_node)
        workflow.add_node("method_analyzer", self.method_analyzer_node)
        workflow.add_node("table_analyzer", self.table_analyzer_node)
        workflow.add_node("innovation_evaluator", self.innovation_evaluator_node)
        workflow.add_node("critical_evaluator", self.critical_evaluator_node)
        workflow.add_node("reporter", self.reporter_node)

        workflow.set_entry_point("extractor")
        workflow.add_edge("extractor", "domain_analyzer")
        workflow.add_edge("extractor", "motivation_analyzer")
        workflow.add_edge("extractor", "method_analyzer")
        workflow.add_edge("extractor", "table_analyzer")
        workflow.add_edge("domain_analyzer", "innovation_evaluator")
        workflow.add_edge("motivation_analyzer", "innovation_evaluator")
        workflow.add_edge("method_analyzer", "innovation_evaluator")
        workflow.add_edge("table_analyzer", "innovation_evaluator")
        workflow.add_edge("domain_analyzer", "critical_evaluator")
        workflow.add_edge("motivation_analyzer", "critical_evaluator")
        workflow.add_edge("method_analyzer", "critical_evaluator")
        workflow.add_edge("table_analyzer", "critical_evaluator")
        workflow.add_edge("innovation_evaluator", "reporter")
        workflow.add_edge("critical_evaluator", "reporter")
        workflow.add_edge("reporter", END)

        return workflow.compile(checkpointer=MemorySaver())

    async def analyze(self, paper_text: str, image_md: str = "", tables: List[TableReference] = None, table_markdown: str = ""):
        initial_state = {
            "paper_text": paper_text,
            "paper_hash": "",  # 用于 Context Cache
            "elements": [],
            "images": [],
            "tables": tables if tables is not None else [],
            "table_markdown": table_markdown,
            "table_analysis": {},
            "image_markdown": image_md,
            "extraction": {}, "domain_analysis": {}, "motivation_analysis": {}, "method_analysis": {},
            "innovation_evaluation": {}, "critical_evaluation": {}, "execution_log": [],
            "errors": [], "final_report": None,
            "context_cache_id": None,
            "trace_id": None
        }
        config = {
            "configurable": {"thread_id": f"thread_{int(time.time())}"},
            "callbacks": [self.langfuse_handler],
            "metadata": {"task": "paper_analysis"}
        }
        return await self.graph.ainvoke(initial_state, config=config)


async def run_demo():
    print("--- [1/4] 初始化配置 ---")
    orchestrator = FlatOrchestrator(LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL)
    print("\n--- [2/4] 准备测试数据 ---")
    mock_paper = """
    标题: Attention Is All You Need
    摘要: 我们提出了一种新的简单网络架构，Transformer，它完全基于注意力机制，完全放弃了循环和卷积。
    实验结果表明，这些模型在质量上更优，同时更具可并行性，训练所需时间显著减少。
    方法论: 核心在于 Scaled Dot-Product Attention 和 Multi-Head Attention。
    我们使用堆叠的自注意力和逐点全连接层来构建编码器和解码器...
    """

    mock_image_md = "![Fig 1](img_0) - Transformer 架构图"
    print("\n--- [3/4] 启动异步分析流 ---")
    print("(Layer 1 -> Layer 2 并行 -> Layer 3 并行 -> Layer 4)")

    start_time = datetime.now()
    result = await orchestrator.analyze(mock_paper, mock_image_md)
    end_time = datetime.now()

    print(f"\n分析完成! 总耗时: {end_time - start_time}")

    print("\n--- [4/4] 验证结果 ---")

    # 验证执行日志
    print("\n[LangGraph 执行顺序验证]:")
    for log in result.get("execution_log", []):
        print(f"- 节点 {log['node']} 状态: {log.get('status', 'success')}")

    # 验证报告生成
    print("\n[最终报告预览]:")
    print("-" * 30)
    print(result.get("final_report", "报告生成失败")[:500] + "...")
    print("-" * 30)

    if result.get("errors"):
        print(f"\n⚠️ 检测到错误: {result['errors']}")

if __name__ == "__main__":
    # 在 Python 脚本中直接运行
    import asyncio
    asyncio.run(run_demo())
