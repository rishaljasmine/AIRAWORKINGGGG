from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi import Body
from pydantic import BaseModel
from typing import Optional
from agent import ask_agent #
import uuid
import os
from fastapi.staticfiles import StaticFiles

app = FastAPI(
    title="AI Science Teacher",
    version="1.0",
    description="A FastAPI server for the AI Science Teacher LangChain agent."
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Adjust this in production for security
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve images statically from the project's images folder
IMAGES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")
if os.path.isdir(IMAGES_DIR):
    print(f"[DEBUG] Static images directory mounted at /images -> {IMAGES_DIR}")
    app.mount("/images", StaticFiles(directory=IMAGES_DIR), name="images")
else:
    print(f"[WARN] Images directory not found: {IMAGES_DIR}")

@app.get("/")
def home():
    return {"message": "AI Science Teacher Backend is running!"}

class ChatRequest(BaseModel):
    query: str
    thread_id: Optional[str] = None
    interruption_context: Optional[str] = ""


@app.post("/chat")
def chat(
    # Prefer JSON body from frontend; keep query params as a backward-compatible fallback
    body: Optional[ChatRequest] = Body(default=None),
    query: Optional[str] = None,
    thread_id: Optional[str] = None,
    interruption_context: Optional[str] = "",
):
    """
    Handles user queries and routes them to the AI Teacher Agent.
    Accepts either a JSON body or query parameters for backward compatibility.
    Always returns a 200 with a friendly message so the frontend doesn't show a generic error.
    """
    try:
        # Merge inputs with body taking precedence
        effective_query = (body.query if body and body.query is not None else query) or ""
        effective_thread_id = (body.thread_id if body and body.thread_id else thread_id) or str(uuid.uuid4())
        effective_interruption = (
            body.interruption_context if body and body.interruption_context is not None else interruption_context or ""
        )

        if not effective_query.strip():
            return {"response": "Please provide a question to ask the AI Teacher."}

        if effective_interruption:
            full_query = (
                f"Before we paused, we were discussing: '{effective_interruption}'. "
                f"A student asked: '{effective_query}'. "
                f"Please answer the question clearly and then smoothly continue the lesson from there."
            )
        else:
            full_query = effective_query

        response = ask_agent(full_query, thread_id=effective_thread_id) #
        return {"response": response}
    except Exception as exc:  # noqa: BLE001 - surface a friendly message to UI
        # Keep status 200 so the UI shows the message instead of a generic fallback
        return {"response": f"Sorry, something went wrong handling your request: {exc}"}