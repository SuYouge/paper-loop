"""
记录管理模块 - 保存对话历史和 JSON 输出数据
按上传文件名归类存储
"""

import json
import os
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Dict, Any, Optional
import shutil
import types


class AnalysisRecorder:
    """分析记录管理器 - 按文件名归类存储"""

    def __init__(self, base_dir: str = "./records"):
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(exist_ok=True)

    def _sanitize_filename(self, filename: str) -> str:
        """清理文件名，移除非法字符"""
        # 移除路径分隔符和非法字符
        invalid_chars = '<>:"/\\|?*'
        for char in invalid_chars:
            filename = filename.replace(char, '_')
        return filename.strip()

    def _get_record_dir(self, pdf_name: str) -> Path:
        """获取指定 PDF 的记录目录"""
        # 使用 PDF 文件名（不含扩展名）作为目录名
        safe_name = self._sanitize_filename(Path(pdf_name).stem)
        record_dir = self.base_dir / safe_name
        record_dir.mkdir(exist_ok=True)
        return record_dir

    def save_analysis(self,
                      pdf_name: str,
                      paper_text: str,
                      report: Dict[str, Any],
                      image_markdown: str,
                      elements: Optional[list] = None,
                      images: Optional[list] = None,
                      tables: Optional[list] = None,
                      table_markdown: str = "") -> str:
        """
        保存一次完整的分析记录

        Args:
            pdf_name: 上传的 PDF 文件名
            paper_text: 提取的论文文本
            report: orchestrator 返回的完整报告字典
            image_markdown: 图片索引状态的 markdown
            elements: 文档元素列表（可选）
            images: 图片引用列表（可选）
            tables: 表格引用列表（可选）
            table_markdown: 表格索引状态的 markdown（可选）

        Returns:
            保存的记录目录路径
        """
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        record_dir = self._get_record_dir(pdf_name)
        session_dir = record_dir / timestamp
        session_dir.mkdir(exist_ok=True)

        # 1. 保存元数据
        metadata = {
            "pdf_name": pdf_name,
            "analysis_time": datetime.now().isoformat(),
            "timestamp": timestamp,
            "text_length": len(paper_text),
            "has_report": bool(report.get("final_report")),
            "errors": report.get("errors", [])
        }
        with open(session_dir / "metadata.json", "w", encoding="utf-8") as f:
            json.dump(metadata, f, ensure_ascii=False, indent=2)

        # 2. 保存论文原文
        with open(session_dir / "paper_text.txt", "w", encoding="utf-8") as f:
            f.write(paper_text)

        # 3. 保存完整的 JSON 输出数据
        # 将 report 字典转换为可序列化的格式
        serializable_report = self._make_serializable(report)
        with open(session_dir / "analysis_result.json", "w", encoding="utf-8") as f:
            json.dump(serializable_report, f, ensure_ascii=False, indent=2)

        # 4. 保存对话记录（模拟对话流程）
        conversation = self._build_conversation(pdf_name, paper_text, report, image_markdown, table_markdown)
        with open(session_dir / "conversation.md", "w", encoding="utf-8") as f:
            f.write(conversation)

        # 5. 保存图片索引状态
        with open(session_dir / "image_index.md", "w", encoding="utf-8") as f:
            f.write(image_markdown)

        # 6. 保存表格索引状态
        if table_markdown:
            with open(session_dir / "table_index.md", "w", encoding="utf-8") as f:
                f.write(table_markdown)

        # 6. 保存原始数据（如果提供）
        if elements:
            serializable_elements = self._make_serializable({"elements": elements})
            with open(session_dir / "elements.json", "w", encoding="utf-8") as f:
                json.dump(serializable_elements, f, ensure_ascii=False, indent=2)

        if images:
            serializable_images = self._make_serializable({"images": images})
            with open(session_dir / "images.json", "w", encoding="utf-8") as f:
                json.dump(serializable_images, f, ensure_ascii=False, indent=2)

        # 8. 保存表格数据（如果提供）
        if tables:
            serializable_tables = self._make_serializable({"tables": tables})
            with open(session_dir / "tables.json", "w", encoding="utf-8") as f:
                json.dump(serializable_tables, f, ensure_ascii=False, indent=2)

        # 7. 创建/更新该 PDF 的索引文件
        self._update_index(record_dir, timestamp, metadata)

        return str(session_dir)

    def _make_serializable(self, obj: Any, _visited: Optional[set] = None) -> Any:
        """将对象转换为可 JSON 序列化的格式，防止循环引用"""
        if _visited is None:
            _visited = set()

        # 处理基本类型（直接返回）
        if obj is None or isinstance(obj, (str, int, float, bool)):
            return obj

        # 防止循环引用：使用 id() 跟踪已访问对象
        obj_id = id(obj)
        if obj_id in _visited:
            return f"<CircularRef: {type(obj).__name__}>"
        _visited.add(obj_id)

        try:
            if isinstance(obj, dict):
                return {k: self._make_serializable(v, _visited) for k, v in obj.items()}
            elif isinstance(obj, types.MappingProxyType):
                # 处理 mappingproxy 类型
                return {k: self._make_serializable(v, _visited) for k, v in obj.items()}
            elif isinstance(obj, (list, tuple)):
                return [self._make_serializable(item, _visited) for item in obj]
            elif isinstance(obj, datetime):
                return obj.isoformat()
            elif isinstance(obj, (set, frozenset)):
                return [self._make_serializable(item, _visited) for item in obj]
            elif isinstance(obj, Enum):
                # 处理枚举类型
                return obj.value
            elif hasattr(obj, '__dict__') and not isinstance(obj, type):
                # 处理 dataclass 等对象（排除类本身）
                return self._make_serializable(obj.__dict__, _visited)
            elif hasattr(obj, '__iter__') and not isinstance(obj, (str, bytes)):
                # 处理其他可迭代对象
                try:
                    return [self._make_serializable(item, _visited) for item in obj]
                except TypeError:
                    return str(obj)
            else:
                # 对于不可序列化的对象，转为字符串
                try:
                    json.dumps(obj)
                    return obj
                except (TypeError, ValueError):
                    return str(obj)
        finally:
            # 递归返回时移除当前对象 id（允许同一对象出现在不同分支）
            _visited.discard(obj_id)

    def _build_conversation(self,
                           pdf_name: str,
                           paper_text: str,
                           report: Dict[str, Any],
                           image_markdown: str,
                           table_markdown: str = "") -> str:
        """构建对话记录 Markdown"""

        lines = [
            "# 论文分析对话记录",
            "",
            f"**PDF 文件**: `{pdf_name}`",
            f"**分析时间**: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            f"**论文长度**: {len(paper_text)} 字符",
            "",
            "---",
            "",
            "## 用户输入",
            "",
            f"上传文件: `{pdf_name}`",
            "",
            "---",
            "",
            "## Layer 1: 信息提取 (Extractor)",
            "",
            "### 提取的基本信息",
        ]

        extraction = report.get("extraction", {})
        if extraction:
            lines.append("")
            lines.append("```json")
            lines.append(json.dumps(extraction, ensure_ascii=False, indent=2))
            lines.append("```")
        else:
            lines.append("*暂无数据*")

        lines.extend([
            "",
            "---",
            "",
            "## Layer 2: 并行分析 (Analyzers)",
            "",
            "### 领域分析 (Domain)",
        ])

        domain = report.get("domain_analysis", {})
        if domain:
            lines.append("")
            lines.append("```json")
            lines.append(json.dumps(domain, ensure_ascii=False, indent=2))
            lines.append("```")
        else:
            lines.append("*暂无数据*")

        lines.extend([
            "",
            "### 动机分析 (Motivation)",
        ])

        motivation = report.get("motivation_analysis", {})
        if motivation:
            lines.append("")
            lines.append("```json")
            lines.append(json.dumps(motivation, ensure_ascii=False, indent=2))
            lines.append("```")
        else:
            lines.append("*暂无数据*")

        lines.extend([
            "",
            "### 方法分析 (Method)",
        ])

        method = report.get("method_analysis", {})
        if method:
            lines.append("")
            lines.append("```json")
            lines.append(json.dumps(method, ensure_ascii=False, indent=2))
            lines.append("```")
        else:
            lines.append("*暂无数据*")

        lines.extend([
            "",
            "---",
            "",
            "## Layer 3: 综合评估 (Evaluators)",
            "",
            "### 创新点评估 (Innovation)",
        ])

        innovation = report.get("innovation_evaluation", {})
        if innovation:
            lines.append("")
            lines.append("```json")
            lines.append(json.dumps(innovation, ensure_ascii=False, indent=2))
            lines.append("```")
        else:
            lines.append("*暂无数据*")

        lines.extend([
            "",
            "### 批判性审查 (Critical)",
        ])

        critical = report.get("critical_evaluation", {})
        if critical:
            lines.append("")
            lines.append("```json")
            lines.append(json.dumps(critical, ensure_ascii=False, indent=2))
            lines.append("```")
        else:
            lines.append("*暂无数据*")

        lines.extend([
            "",
            "---",
            "",
            "## Layer 4: 最终报告 (Reporter)",
            "",
        ])

        final_report = report.get("final_report", "")
        if final_report:
            lines.append(final_report)
        else:
            lines.append("*报告生成失败*")

        lines.extend([
            "",
            "---",
            "",
            "## 执行日志",
            "",
        ])

        execution_log = report.get("execution_log", [])
        if execution_log:
            lines.append("| 节点 | 状态 |")
            lines.append("|------|------|")
            for log in execution_log:
                node = log.get("node", "unknown")
                status = log.get("status", "unknown")
                lines.append(f"| {node} | {status} |")
        else:
            lines.append("*暂无执行日志*")

        lines.extend([
            "",
            "---",
            "",
            "## 图片索引状态",
            "",
            image_markdown,
            "",
            "---",
            "",
            "## 表格索引状态",
            "",
            table_markdown if table_markdown else "*无表格数据*",
            "",
            "---",
            "",
            "## 错误信息",
            "",
        ])

        errors = report.get("errors", [])
        if errors:
            for error in errors:
                lines.append(f"- ⚠️ {error}")
        else:
            lines.append("*无错误*")

        lines.append("")

        return "\n".join(lines)

    def _update_index(self, record_dir: Path, timestamp: str, metadata: Dict):
        """更新该 PDF 的分析记录索引"""
        index_file = record_dir / "index.json"

        index_data = []
        if index_file.exists():
            with open(index_file, "r", encoding="utf-8") as f:
                try:
                    index_data = json.load(f)
                except json.JSONDecodeError:
                    index_data = []

        # 添加新记录
        index_data.append({
            "timestamp": timestamp,
            "analysis_time": metadata["analysis_time"],
            "has_report": metadata["has_report"],
            "errors_count": len(metadata["errors"])
        })

        # 按时间倒序排列
        index_data.sort(key=lambda x: x["timestamp"], reverse=True)

        with open(index_file, "w", encoding="utf-8") as f:
            json.dump(index_data, f, ensure_ascii=False, indent=2)

    def get_all_records(self) -> Dict[str, list]:
        """获取所有记录概览"""
        records = {}
        for pdf_dir in self.base_dir.iterdir():
            if pdf_dir.is_dir():
                index_file = pdf_dir / "index.json"
                if index_file.exists():
                    with open(index_file, "r", encoding="utf-8") as f:
                        try:
                            records[pdf_dir.name] = json.load(f)
                        except json.JSONDecodeError:
                            records[pdf_dir.name] = []
                else:
                    # 没有索引文件，扫描目录
                    sessions = []
                    for session_dir in pdf_dir.iterdir():
                        if session_dir.is_dir():
                            sessions.append({
                                "timestamp": session_dir.name,
                                "analysis_time": datetime.fromtimestamp(
                                    session_dir.stat().st_mtime
                                ).isoformat()
                            })
                    sessions.sort(key=lambda x: x["timestamp"], reverse=True)
                    records[pdf_dir.name] = sessions
        return records

    def get_record_summary(self) -> str:
        """生成记录摘要 Markdown"""
        records = self.get_all_records()

        lines = [
            "# 分析记录总览",
            "",
            f"**记录根目录**: `{self.base_dir.absolute()}`",
            f"**总论文数**: {len(records)}",
            "",
        ]

        for pdf_name, sessions in sorted(records.items()):
            lines.append(f"## {pdf_name}")
            lines.append("")
            lines.append(f"分析次数: {len(sessions)}")
            lines.append("")
            lines.append("| 时间 | 是否有报告 | 错误数 |")
            lines.append("|------|------------|--------|")

            for session in sessions[:10]:  # 只显示最近 10 次
                ts = session.get("timestamp", "unknown")
                has_report = "✅" if session.get("has_report") else "❌"
                errors = session.get("errors_count", 0)
                errors_display = f"{errors} 个" if errors > 0 else "-"
                lines.append(f"| `{ts}` | {has_report} | {errors_display} |")

            if len(sessions) > 10:
                lines.append(f"| ... 还有 {len(sessions) - 10} 次记录 | | |")

            lines.append("")

        return "\n".join(lines)


# 单例实例
_default_recorder: Optional[AnalysisRecorder] = None


def get_recorder(base_dir: str = "./records") -> AnalysisRecorder:
    """获取默认记录器实例"""
    global _default_recorder
    if _default_recorder is None:
        _default_recorder = AnalysisRecorder(base_dir)
    return _default_recorder
