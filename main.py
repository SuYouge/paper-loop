import gradio as gr
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, Dict, Any
from pathlib import Path
import uvicorn
import shutil

from perception import DoclingPerceptionLayer
from orchestrator import FlatOrchestrator
from common import LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL
from record_manager import get_recorder


# ============== Pydantic 模型定义 ==============

class AnalyzeRequest(BaseModel):
    """Zotero API 请求模型"""
    pdf_path: str
    output_dir: Optional[str] = None
    save_to_zotero: bool = True  # 是否将结果保存为 Zotero 附件


class AnalyzeResponse(BaseModel):
    """Zotero API 响应模型"""
    status: str
    message: str
    pdf_name: str
    analysis: Dict[str, Any]
    record_path: Optional[str] = None
    saved_files: list = []


class AnalysisSummary(BaseModel):
    """分析摘要"""
    pdf_name: str
    has_report: bool
    errors: list
    record_path: str


# ============== 核心服务类 ==============

class PaperAnalysisService:
    """论文分析服务 - 同时支持 UI 和 API"""

    def __init__(self):
        self.perception = DoclingPerceptionLayer()
        self.orchestrator = FlatOrchestrator(
            LANGFUSE_PUBLIC_KEY,
            LANGFUSE_SECRET_KEY,
            LANGFUSE_BASE_URL
        )
        self.recorder = get_recorder("./records")

    async def analyze_pdf(self,
                         pdf_path: str,
                         output_dir: Optional[str] = None,
                         save_to_zotero: bool = True) -> Dict[str, Any]:
        """
        核心分析方法 - 被 UI 和 API 共同调用

        Args:
            pdf_path: PDF 文件路径
            output_dir: 可选的自定义输出目录（Zotero 附件目录）
            save_to_zotero: 是否保存结果到 Zotero 目录

        Returns:
            包含分析结果和文件路径的字典
        """
        pdf_path = Path(pdf_path)
        if not pdf_path.exists():
            raise FileNotFoundError(f"PDF 文件不存在: {pdf_path}")

        pdf_name = pdf_path.name

        # 1. Docling 解析
        parse_result = await self.perception.parse(str(pdf_path))

        # 2. Agent 分析
        report = await self.orchestrator.analyze(
            parse_result["full_text"],
            parse_result["image_markdown"],
            tables=parse_result.get("tables"),
            table_markdown=parse_result.get("table_markdown", "")
        )

        # 3. 保存记录
        record_path = self.recorder.save_analysis(
            pdf_name=pdf_name,
            paper_text=parse_result["full_text"],
            report=report,
            image_markdown=parse_result["image_markdown"],
            elements=parse_result.get("elements"),
            images=parse_result.get("images"),
            tables=parse_result.get("tables"),
            table_markdown=parse_result.get("table_markdown", "")
        )

        # 4. 如果指定了输出目录（Zotero 附件目录），复制关键文件过去
        saved_files = []
        if output_dir and save_to_zotero:
            output_dir = Path(output_dir)
            output_dir.mkdir(parents=True, exist_ok=True)

            # 复制分析结果 JSON
            src_json = Path(record_path) / "analysis_result.json"
            dst_json = output_dir / f"{pdf_path.stem}_analysis.json"
            if src_json.exists():
                shutil.copy(src_json, dst_json)
                saved_files.append(str(dst_json))

            # 复制对话记录
            src_md = Path(record_path) / "conversation.md"
            dst_md = output_dir / f"{pdf_path.stem}_conversation.md"
            if src_md.exists():
                shutil.copy(src_md, dst_md)
                saved_files.append(str(dst_md))

            # 复制元数据
            src_meta = Path(record_path) / "metadata.json"
            dst_meta = output_dir / f"{pdf_path.stem}_metadata.json"
            if src_meta.exists():
                shutil.copy(src_meta, dst_meta)
                saved_files.append(str(dst_meta))

        return {
            "status": "success",
            "pdf_name": pdf_name,
            "record_path": record_path,
            "saved_files": saved_files,
            "analysis": {
                "extraction": report.get("extraction", {}),
                "domain_analysis": report.get("domain_analysis", {}),
                "motivation_analysis": report.get("motivation_analysis", {}),
                "method_analysis": report.get("method_analysis", {}),
                "table_analysis": report.get("table_analysis", {}),
                "innovation_evaluation": report.get("innovation_evaluation", {}),
                "critical_evaluation": report.get("critical_evaluation", {}),
                "final_report": report.get("final_report", ""),
                "execution_log": report.get("execution_log", []),
                "errors": report.get("errors", [])
            }
        }


# ============== Gradio UI 层 ==============

class PaperAnalysisUI:
    """Gradio 界面 - V3"""

    def __init__(self, service: PaperAnalysisService):
        self.service = service

    async def process_paper(self, pdf_file) -> tuple:
        """处理论文，返回报告和图片状态"""
        if pdf_file is None:
            return "请先上传 PDF 文件", ""

        try:
            result = await self.service.analyze_pdf(
                pdf_path=pdf_file.name,
                save_to_zotero=False  # UI 上传不需要保存到 Zotero
            )

            report = result["analysis"]
            final_report_str = report.get("final_report", "")

            if not final_report_str:
                final_report_str = "⚠️ 分析已完成，但未能生成最终报告文本。请检查执行日志。"
                if report.get("errors"):
                    final_report_str += f"\n\n错误信息：\n" + "\n".join(report["errors"])

            # 在报告中添加记录路径信息
            final_report_str += f"\n\n---\n\n📁 **分析记录已保存**: `{result['record_path']}`"

            return final_report_str, result["analysis"].get("image_markdown", "")

        except Exception as e:
            import traceback
            return f"处理失败: {str(e)}\n\n```\n{traceback.format_exc()}\n```", ""

    def create_interface(self) -> gr.Blocks:
        """创建 Gradio 界面"""
        with gr.Blocks(title="Paper Analysis Agent Loop V3") as demo:
            gr.Markdown("""
            # 📄 Paper Analysis Agent Loop V3

            **扁平化 4 层架构** + **Context Cache** + **Langfuse 提示词管理** + **图片索引可视化**

            ```
            Layer 1: Extractor
                 ↓
            Layer 2: Domain | Motivation | Method (并行)
                 ↓
            Layer 3: Innovation | Critical (并行)
                 ↓
            Layer 4: Reporter
            ```
            """)

            with gr.Row():
                with gr.Column(scale=1):
                    pdf_input = gr.File(
                        label="上传论文 PDF",
                        file_types=[".pdf"]
                    )
                    analyze_btn = gr.Button("开始分析", variant="primary")

                    gr.Markdown("""
                    **V3 新特性:**
                    1. **扁平化架构** - 4 层清晰分层，并行执行
                    2. **Context Cache** - 论文文本前缀复用
                    3. **Langfuse 提示词** - 动态管理、版本追踪
                    4. **Zotero 集成** - API 支持外部调用

                    **API 端点:**
                    - `POST /api/analyze` - 分析 PDF
                    - `GET /api/health` - 健康检查
                    - `GET /api/records` - 获取记录列表

                    **图片状态说明:**
                    - ⚪ 未索引
                    - 🟡 索引中
                    - 🟢 已索引
                    - 🔵 被引用
                    - 🟣 在上下文中
                    """)

                with gr.Column(scale=2):
                    with gr.Tabs():
                        with gr.TabItem("📊 分析报告"):
                            output_report = gr.Markdown(label="分析结果")
                        with gr.TabItem("📷 图片索引"):
                            output_images = gr.Markdown(label="图片索引状态")
                        with gr.TabItem("📁 历史记录"):
                            refresh_btn = gr.Button("🔄 刷新记录列表", size="sm")
                            records_output = gr.Markdown(label="分析记录总览")

            # 刷新记录按钮事件
            refresh_btn.click(
                fn=lambda: self.service.recorder.get_record_summary(),
                outputs=[records_output]
            )

            analyze_btn.click(
                fn=self.process_paper,
                inputs=[pdf_input],
                outputs=[output_report, output_images]
            )

        return demo


# ============== FastAPI 应用 ==============

def create_app() -> FastAPI:
    """创建 FastAPI 应用"""
    app = FastAPI(
        title="Paper Loop API",
        description="论文分析服务 - Zotero 集成",
        version="3.0.0"
    )

    # CORS 配置 - 允许 Zotero 插件跨域访问
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],  # 生产环境应该限制具体域名
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # 初始化服务
    service = PaperAnalysisService()

    # ============== API 路由 ==============

    @app.get("/api/health")
    async def health_check():
        """健康检查端点"""
        return {
            "status": "healthy",
            "service": "paper-loop",
            "version": "3.0.0"
        }

    @app.post("/api/analyze", response_model=AnalyzeResponse)
    async def analyze_paper(request: AnalyzeRequest):
        """
        分析论文 API - Zotero 插件调用此接口

        **参数:**
        - `pdf_path`: PDF 文件的绝对路径
        - `output_dir`: 可选，分析结果保存目录（Zotero 附件目录）
        - `save_to_zotero`: 是否保存结果到 Zotero 目录

        **返回:**
        - 完整的分析结果 JSON
        - 保存的文件路径列表
        """
        try:
            result = await service.analyze_pdf(
                pdf_path=request.pdf_path,
                output_dir=request.output_dir,
                save_to_zotero=request.save_to_zotero
            )

            return AnalyzeResponse(
                status="success",
                message="分析完成",
                pdf_name=result["pdf_name"],
                analysis=result["analysis"],
                record_path=result["record_path"],
                saved_files=result["saved_files"]
            )

        except FileNotFoundError as e:
            raise HTTPException(status_code=404, detail=str(e))
        except Exception as e:
            import traceback
            raise HTTPException(status_code=500, detail=f"分析失败: {str(e)}\n{traceback.format_exc()}")

    @app.get("/api/records")
    async def get_records():
        """获取所有分析记录"""
        return service.recorder.get_all_records()

    @app.get("/api/records/{pdf_name}")
    async def get_record_detail(pdf_name: str):
        """获取特定 PDF 的分析记录详情"""
        records = service.recorder.get_all_records()
        if pdf_name not in records:
            raise HTTPException(status_code=404, detail=f"未找到 {pdf_name} 的记录")
        return records[pdf_name]

    # ============== 挂载 Gradio ==============

    ui = PaperAnalysisUI(service)
    gradio_app = ui.create_interface()

    # 将 Gradio 挂载到 /ui 路径
    app = gr.mount_gradio_app(app, gradio_app, path="/")

    return app


# ============== 启动入口 ==============

app = create_app()

if __name__ == "__main__":
    # 启动服务
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=7862,
        reload=True,
        log_level="info"
    )
