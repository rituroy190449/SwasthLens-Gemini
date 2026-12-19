"""SwasthLens ADK Package entrypoint exposing root_agent for `adk web` and `adk deploy cloud_run`."""

from .agent import clinical_pipeline_agent, root_agent

__all__ = ["root_agent", "clinical_pipeline_agent"]
