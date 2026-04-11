
# from common import *
from docling.document_converter import DocumentConverter, PdfFormatOption
from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import PdfPipelineOptions
from docling_core.types.doc import PictureItem, TextItem, TableItem
import base64
from enum import Enum
from dataclasses import dataclass, field
from datetime import datetime
from typing import Dict, List, Any, Optional
import io
from pathlib import Path


class ImageIndexStatus(Enum):
    """图片索引状态"""
    NOT_INDEXED = "not_indexed"      # 未索引
    INDEXING = "indexing"            # 索引中
    INDEXED = "indexed"              # 已索引，未引用
    REFERENCED = "referenced"        # 已被文本引用
    IN_CONTEXT = "in_context"        # 已加入上下文


@dataclass
class ImageReference:
    """图片引用信息"""
    id: str
    page: int
    status: ImageIndexStatus
    figure_number: Optional[str] = None
    caption: Optional[str] = None
    referenced_by: List[str] = field(default_factory=list)  # 引用此图片的文本ID
    thumbnail: Optional[str] = None  # base64 缩略图
    added_to_context_at: Optional[datetime] = None


@dataclass
class TableReference:
    """表格引用信息"""
    id: str
    page: int
    table_number: Optional[str] = None
    content: Optional[str] = None  # 表格内容（Markdown/文本格式）
    referenced_by: List[str] = field(default_factory=list)  # 引用此表格的文本ID
    caption: Optional[str] = None


# ============== Docling 感知层 + 图片索引 ==============
class DoclingPerceptionLayer:
    """Docling 感知层 - 带图片索引状态跟踪"""

    def __init__(self):
        pipeline_options = PdfPipelineOptions(
            generate_picture_images=True,
            generate_page_images=False,
            images_scale=2.0
        )
        self.converter = DocumentConverter(
            format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options)}
        )
        self.doc = None
        self.images: List[ImageReference] = []
        self.tables: List[TableReference] = []

    async def parse(self, pdf_path: str) -> Dict[str, Any]:
        """解析 PDF，提取文本和图片，建立索引"""
        result = self.converter.convert(pdf_path)
        self.doc = result.document

        elements = []
        self.images = []
        self.tables = []

        # 遍历文档元素
        for item, _level in self.doc.iterate_items():
            if isinstance(item, TextItem):
                elements.append({
                    "id": f"text_{len(elements)}",
                    "type": "text",
                    "content": item.text,
                    "page": item.prov[0].page_no if item.prov else 0
                })
            elif isinstance(item, PictureItem):
                # 创建图片引用（延迟加载）
                img_ref = ImageReference(
                    id=f"img_{len(self.images)}",
                    page=item.prov[0].page_no if item.prov else 0,
                    status=ImageIndexStatus.NOT_INDEXED,
                    figure_number=None,  # 后续推断
                    caption=None
                )
                self.images.append(img_ref)
            elif isinstance(item, TableItem):
                # 创建表格引用
                table_ref = TableReference(
                    id=f"table_{len(self.tables)}",
                    page=item.prov[0].page_no if item.prov else 0,
                    table_number=None,  # 后续推断
                    content=item.export_to_markdown(doc=self.doc) if hasattr(item, 'export_to_markdown') else (item.text if hasattr(item, 'text') else str(item)),
                    caption=None
                )
                self.tables.append(table_ref)

        # 执行语义引用扫描，更新图片和表格索引状态
        await self._scan_references(elements)

        # 生成图片索引 Markdown
        image_markdown = self._generate_image_markdown()
        # 生成表格索引 Markdown
        table_markdown = self._generate_table_markdown()

        full_text = "\n".join([e["content"] for e in elements if e["type"] == "text"])

        return {
            "full_text": full_text,
            "elements": elements,
            "images": self.images,
            "tables": self.tables,
            "image_markdown": image_markdown,
            "table_markdown": table_markdown,
            "page_count": len(self.doc.pages),
            "metadata": {
                "char_count": len(full_text),
                "text_blocks": len([e for e in elements if e["type"] == "text"]),
                "image_count": len(self.images),
                "table_count": len(self.tables)
            }
        }

    async def _scan_references(self, elements: List[Dict]):
        """扫描文本中的图片和表格引用，更新状态"""
        import re

        # 引用模式
        ref_patterns = [
            (r'(?:Figure|Fig\.?|图)\s*(\d+[a-zA-Z]?)', "figure"),
            (r'(?:Table|Tab\.?|表)\s*(\d+[a-zA-Z]?)', "table"),
        ]

        for elem in elements:
            if elem["type"] != "text":
                continue

            text = elem["content"]

            for pattern, ref_type in ref_patterns:
                matches = re.finditer(pattern, text, re.IGNORECASE)
                for match in matches:
                    ref_num = match.group(1)

                    # 根据引用类型查找对应的图片或表格
                    if ref_type == "figure":
                        for img in self.images:
                            if img.status == ImageIndexStatus.NOT_INDEXED:
                                # 简单匹配：同页或相近页码
                                if abs(img.page - elem["page"]) <= 2:
                                    img.figure_number = ref_num
                                    img.status = ImageIndexStatus.REFERENCED
                                    img.referenced_by.append(elem["id"])
                    elif ref_type == "table":
                        for table in self.tables:
                            if table.table_number is None:
                                # 简单匹配：同页或相近页码
                                if abs(table.page - elem["page"]) <= 2:
                                    table.table_number = ref_num
                                    table.referenced_by.append(elem["id"])

    def _generate_image_markdown(self) -> str:
        """生成图片索引状态的 Markdown 展示"""
        lines = ["### 📷 图片索引状态\n"]

        status_icons = {
            ImageIndexStatus.NOT_INDEXED: "⚪",
            ImageIndexStatus.INDEXING: "🟡",
            ImageIndexStatus.INDEXED: "🟢",
            ImageIndexStatus.REFERENCED: "🔵",
            ImageIndexStatus.IN_CONTEXT: "🟣"
        }

        status_labels = {
            ImageIndexStatus.NOT_INDEXED: "未索引",
            ImageIndexStatus.INDEXING: "索引中",
            ImageIndexStatus.INDEXED: "已索引",
            ImageIndexStatus.REFERENCED: "被引用",
            ImageIndexStatus.IN_CONTEXT: "在上下文中"
        }

        for img in self.images:
            icon = status_icons.get(img.status, "⚪")
            label = status_labels.get(img.status, "未知")
            fig_num = f" (图 {img.figure_number})" if img.figure_number else ""

            lines.append(f"{icon} **{img.id}** - 第{img.page}页{fig_num} - {label}")

            if img.referenced_by:
                lines.append(f"   └─ 被 {len(img.referenced_by)} 处文本引用")

        lines.append(f"\n**总计**: {len(self.images)} 张图片")
        lines.append(f"- 🟣 在上下文中: {sum(1 for i in self.images if i.status == ImageIndexStatus.IN_CONTEXT)}")
        lines.append(f"- 🔵 被引用: {sum(1 for i in self.images if i.status == ImageIndexStatus.REFERENCED)}")
        lines.append(f"- ⚪ 未索引: {sum(1 for i in self.images if i.status == ImageIndexStatus.NOT_INDEXED)}")

        return "\n".join(lines)

    def _generate_table_markdown(self) -> str:
        """生成表格索引状态的 Markdown 展示"""
        lines = ["### 📊 表格索引状态\n"]

        for table in self.tables:
            table_num = f" (表 {table.table_number})" if table.table_number else ""
            lines.append(f"📋 **{table.id}** - 第{table.page}页{table_num}")
            if table.referenced_by:
                lines.append(f"   └─ 被 {len(table.referenced_by)} 处文本引用")

        lines.append(f"\n**总计**: {len(self.tables)} 个表格")
        return "\n".join(lines)

    def get_image_for_context(self, img_id: str) -> Optional[Dict]:
        """获取图片并标记为已加入上下文"""
        for img in self.images:
            if img.id == img_id:
                # 提取图片数据
                idx = int(img.id.split("_")[1])
                if idx < len(self.doc.pictures):
                    picture = self.doc.pictures[idx]
                    try:
                        pil_img = picture.get_image(self.doc)
                        if pil_img:
                            # 转换为 base64
                            buffer = io.BytesIO()
                            pil_img.save(buffer, format='PNG')
                            img_base64 = base64.b64encode(buffer.getvalue()).decode()

                            # 更新状态
                            img.status = ImageIndexStatus.IN_CONTEXT
                            img.added_to_context_at = datetime.now()

                            return {
                                "id": img_id,
                                "base64": img_base64,
                                "page": img.page,
                                "figure_number": img.figure_number
                            }
                    except Exception as e:
                        print(f"[Docling] 提取图片失败: {e}")
                return None
        return None

    def get_referenced_images_for_context(self) -> List[Dict]:
        """获取所有被引用的图片，加入上下文"""
        result = []
        for img in self.images:
            if img.status in [ImageIndexStatus.REFERENCED, ImageIndexStatus.IN_CONTEXT]:
                img_data = self.get_image_for_context(img.id)
                if img_data:
                    result.append(img_data)
        return result

    def update_image_markdown(self) -> str:
        """更新图片索引 Markdown"""
        return self._generate_image_markdown()

async def main():
    # --- 配置区 ---
    INPUT_DIR = "./resource"       # 存放 PDF 的文件夹
    OUTPUT_DIR = "./resource/output"    # 存放 Markdown 结果的文件夹

    # 初始化
    perception = DoclingPerceptionLayer()
    input_path = Path(INPUT_DIR)
    output_path = Path(OUTPUT_DIR)

    # 确保文件夹存在
    output_path.mkdir(exist_ok=True)

    if not input_path.exists():
        print(f"错误: 找不到输入目录 '{INPUT_DIR}'")
        return

    # 获取所有 PDF 文件
    pdf_files = list(input_path.glob("*.pdf"))
    print(f"🔍 找到 {len(pdf_files)} 个待处理文件...\n")



    for pdf_file in pdf_files:
        print(f"🚀 正在解析: {pdf_file.name}")

        try:
            # 核心：使用 await 调用异步 parse 方法
            result = await perception.parse(str(pdf_file))

            # 构造输出文件名 (例如 test.pdf -> test_index.md)
            save_name = output_path / f"{pdf_file.stem}_index.md"

            # 保存结果
            with open(save_name, "w", encoding="utf-8") as f:
                f.write(f"# {pdf_file.name} 解析结果\n\n")
                f.write(result["image_markdown"])
                f.write("\n\n--- \n### 提取的全文预览 (前500字)\n")
                f.write(result["full_text"][:500] + "...")

            print(f"✅ 解析成功！结果已保存至: {save_name}\n")

        except Exception as e:
            print(f"❌ 处理文件 {pdf_file.name} 时出错: {str(e)}")

# 执行入口
if __name__ == "__main__":
    import asyncio
    asyncio.run(main())
