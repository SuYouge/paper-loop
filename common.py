import os
from dotenv import load_dotenv
load_dotenv()

SILICONFLOW_API_KEY = os.getenv("OPENAI_API_KEY")
LANGFUSE_PUBLIC_KEY = os.getenv("LANGFUSE_PUBLIC_KEY", "pk-lf-b382740f-bbf2-4c52-aabf-a2d1582eb13d")
LANGFUSE_SECRET_KEY = os.getenv("LANGFUSE_SECRET_KEY", "sk-lf-e41ea9cd-9973-4c64-b295-97dd2ff58abd")
LANGFUSE_BASE_URL = os.getenv("LANGFUSE_BASE_URL", "http://localhost:3000")
MODEL_NAME = os.getenv("MODEL_NAME", "Pro/deepseek-ai/DeepSeek-V3.2")
LANGFUSE_PROMPT_FOLDER_ID = os.getenv("LANGFUSE_PROMPT_FOLDER_ID")  # Langfuse 中提示词的文件夹 ID
