from typing import Dict, Optional
from langfuse import Langfuse
from common import LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL, LANGFUSE_PROMPT_FOLDER_ID

class PromptManager:
    """Langfuse 提示词管理器 - 负责从云端拉取并缓存提示词"""

    def __init__(self, public_key: str, secret_key: str, host: str):
        self.langfuse = Langfuse(
            public_key=public_key,
            secret_key=secret_key,
            host=host
        )
        self._prompt_cache: Dict[str, str] = {}

    def get_prompt(self, prompt_name: str, version: Optional[int] = None) -> str:
        """从 Langfuse 获取提示词，支持本地缓存与备用默认值"""
        cache_key = f"{prompt_name}:{version or 'latest'}"

        if cache_key in self._prompt_cache:
            return self._prompt_cache[cache_key]

        try:
            # 获取提示词对象
            name_infolder = f"{LANGFUSE_PROMPT_FOLDER_ID}/{prompt_name}"
            prompt_obj = self.langfuse.get_prompt(name_infolder, version=version)
            prompt_text = prompt_obj.prompt if prompt_obj else self._get_default_prompt(prompt_name)
            self._prompt_cache[cache_key] = prompt_text
            return prompt_text
        except Exception as e:
            print(f"[PromptManager] 获取提示词 '{prompt_name}' 失败: {e}, 使用本地备用方案")
            return self._get_default_prompt(prompt_name)

    def _get_default_prompt(self, prompt_name: str) -> str:
        """
        默认提示词注册表（当 Langfuse 连接失败或未定义时使用）
        """
        defaults = {
            "system": "你是一个专业的学术论文分析专家。请基于用户提供的论文正文进行深度分析，并严格以 JSON 格式输出结果。",
            "extractor": "提取论文的标题(title)、作者(authors)、领域(domain)以及作者声称的核心贡献(claimed_contributions)。",
            "domain": "分析论文的学术谱系。识别它基于哪些经典理论，属于该领域的哪个流派，并列出关键的参考文献线索。",
            "motivation": "分析研究动机。作者试图解决什么科学痛点？这个问题在当前学术界是否真实存在且迫切？",
            "method": "详细拆解技术方案。列出核心算法、实验环境、基线模型(Baselines)以及所使用的核心指标。",
            "innovation": "对比分析论文声称的贡献与实际技术方案。评估其创新是突破性的还是增量式的。",
            "critical": "作为审稿人进行批判性审查。指出实验设计、逻辑推导或结论支撑中的潜在弱点和局限性。",
            "table": "分析论文中的表格数据。识别表格类型（结果表、对比表、统计表等），提取关键数据，并解释表格在论文论证中的作用。",
            "reporter": "综合所有分析结果，生成一份结构化、专业且易读的学术分析报告。"
        }
        return defaults.get(prompt_name, "请进行详细的学术分析。")


if __name__ == "__main__":
    # 测试提示词管理器
    manager = PromptManager(
        public_key=LANGFUSE_PUBLIC_KEY,
        secret_key=LANGFUSE_SECRET_KEY,
        host=LANGFUSE_BASE_URL
    )
    # print(manager.get_prompt("extractor"))
    # print(manager.get_prompt("domain"))
    # print(manager.get_prompt("motivation"))
    # print(manager.get_prompt("method"))
    # print(manager.get_prompt("innovation"))
    # print(manager.get_prompt("critical"))
    # print(manager.get_prompt("reporter"))
    print(manager.get_prompt("system"))  # 测试默认提示词
