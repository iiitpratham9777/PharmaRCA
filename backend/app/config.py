import os
from dotenv import load_dotenv

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgresql+psycopg2://pharma:pharma@localhost:5432/pharmarca"
)
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")]
MAX_INPUT_CHARS = 14000  # keeps prompts inside model limits
NOT_PROVIDED = "Not provided"
