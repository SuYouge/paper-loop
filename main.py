import gradio as gr
from perception import DoclingPerceptionLayer, ImageReference
from orchestrator import FlatOrchestrator
from common import LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL
from record_manager import get_recorder

# ============== Gradio 界面层 ==============
class PaperAnalysisUI:
    """Gradio 界面 - V3"""

    def __init__(self):
        self.perception = DoclingPerceptionLayer()
        self.orchestrator = FlatOrchestrator(LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL)
        self.recorder = get_recorder("./records")

    async def process_paper(self, pdf_file) -> tuple:
        """处理论文，返回报告和图片状态"""
        if pdf_file is None:
            return "请先上传 PDF 文件", ""

        try:
            # 1. Docling 解析（带图片索引）
            parse_result = await self.perception.parse(pdf_file.name)

            # 2. 扁平化 Agent 分析
            report = await self.orchestrator.analyze(
                parse_result["full_text"],
                # parse_result["elements"],
                # parse_result["images"],
                parse_result["image_markdown"]
            )

            final_report_str = report.get("final_report")

            # 如果因为某种原因节点没跑完导致没有报告，给一个默认提示
            if not final_report_str:
                final_report_str = "⚠️ 分析已完成，但未能生成最终报告文本。请检查执行日志。"
                if parse_result.get("errors"):
                    final_report_str += f"\n\n错误信息：\n" + "\n".join(parse_result["errors"])

            # 3. 保存记录到本地
            try:
                from pathlib import Path
                pdf_name = Path(pdf_file.name).name
                record_path = self.recorder.save_analysis(
                    pdf_name=pdf_name,
                    paper_text=parse_result["full_text"],
                    report=report,
                    image_markdown=parse_result["image_markdown"],
                    elements=parse_result.get("elements"),
                    images=parse_result.get("images")
                )
                print(f"[Record] 分析记录已保存到: {record_path}")

                # 在报告中添加记录路径信息
                final_report_str += f"\n\n---\n\n📁 **分析记录已保存**: `{record_path}`"
            except Exception as record_err:
                print(f"[Record] 保存记录失败: {record_err}")

            return final_report_str, parse_result["image_markdown"]

        except Exception as e:
            import traceback
            return f"处理失败: {str(e)}\n\n```\n{traceback.format_exc()}\n```", ""

    def launch(self):
        """启动界面"""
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
                    4. **图片索引标记** - 可视化图片引用状态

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
                fn=lambda: self.recorder.get_record_summary(),
                outputs=[records_output]
            )

            analyze_btn.click(
                fn=self.process_paper,
                inputs=[pdf_input],
                outputs=[output_report, output_images]
            )

        demo.launch(server_name="0.0.0.0", server_port=7862, share=False)


if __name__ == "__main__":
    ui = PaperAnalysisUI()
    ui.launch()
