# Optional Laminar tracing

ChatFAQ can associate application-defined spans and standard widget feedback
with a conversation in [Laminar](https://www.lmnr.ai/). Tracing is **opt-in**:
without `LMNR_PROJECT_API_KEY`, neither the backend nor the SDK initializes
Laminar. The integration does not automatically trace prompts or model calls;
each FSM decides which spans and inputs to record.

## Configure the backend and SDK

The backend includes Laminar as a dependency. Set `LMNR_PROJECT_API_KEY` in the
backend's runtime environment to enable feedback export and backend spans.
To create spans from an SDK-based FSM, install the optional extra in that
FSM's environment and set the key there as well:

```shell
pip install 'chatfaq-sdk[laminar]'
```

In the SDK source tree, the equivalent is `poetry install -E laminar`.
Do not put the key in source code, examples, or a widget configuration.
The backend and SDK may run in different processes and need their own
environment settings. If using a custom Laminar endpoint, both also accept
`LMNR_BASE_URL`, `LMNR_HTTP_PORT`, and `LMNR_GRPC_PORT`. Leave them unset to
use the library defaults.

## Trace a project-defined FSM operation

The SDK provides a context manager for code that *you* choose to trace:

```python
from chatfaq_sdk.observability import conversation_span


async def answer(sdk, ctx):
    with conversation_span("my_project.answer", ctx, input={"step": "answer"}):
        # Your FSM work goes here.
        ...
```

Use your own span name and pass only inputs you intend to export. The helper
uses `ctx["platform_conversation_id"]` as the Laminar session ID so that spans
and widget feedback can be found together. During a rolling upgrade, an older
backend may omit that key; the helper then falls back to the internal
`ctx["conversation_id"]`. Avoid relying on correlation with widget feedback
until the backend supplies the public ID. With no key, no conversation ID, or
an unavailable tracing service, tracing is best-effort and must not stop FSM
execution.

The backend also exposes
`back.common.observability.conversation_span(name, session_id, *, input=None)`
for backend code that already knows the public conversation ID. Neither
helper wraps every FSM operation automatically.

## Standard widget feedback

After a widget `UserFeedback` create or update transaction commits, the
backend attempts to export a `chatfaq.user_feedback` span under the public
conversation ID. Feedback linked to messages from different conversations is
not exported. Only known feedback fields are selected: thumb value, star
rating and maximum, a comment truncated to 2,000 characters, and at most
10 selected reasons truncated to 100 characters each. The span also carries
the feedback record ID. Arbitrary client-supplied feedback JSON is **not**
exported. Export failures do not prevent feedback from being saved.

## Conversation feedback

The opt-in conversation-level form added in the Svelte widget stores tags and
an optional comment separately from message `UserFeedback`. After its POST
commits, the backend attempts to export an `internal_tester_feedback` span
under the same public conversation ID. The span carries the selected tags and
comment. Both exporters use the optional backend Laminar helper: missing
credentials or export failures never prevent either feedback record from
being saved.
