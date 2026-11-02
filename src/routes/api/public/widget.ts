/**
 * Embeddable widget loader. A subscriber pastes:
 *   <script src="https://<site>/api/public/widget?key=bqa_..." defer></script>
 * and this script injects a real, working chat bubble on their own website.
 */
import { createFileRoute } from "@tanstack/react-router";

function script(key: string, endpoint: string, name: string, greeting: string, accent: string) {
  return `(function(){
  var KEY=${JSON.stringify(key)},API=${JSON.stringify(endpoint)},NAME=${JSON.stringify(name)},GREETING=${JSON.stringify(greeting)},ACCENT=${JSON.stringify(accent)};
  if(!KEY||window.__bqSqwadWidget)return;window.__bqSqwadWidget=true;
  var cid=localStorage.getItem("bq_widget_contact");
  if(!cid){cid="web_"+Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem("bq_widget_contact",cid);}
  var css=document.createElement("style");
  css.textContent=".bqw{position:fixed;right:18px;bottom:18px;z-index:2147483000;font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}"
   +".bqw-btn{width:58px;height:58px;border-radius:999px;border:0;cursor:pointer;background:"+ACCENT+";color:#fff;font-size:24px;box-shadow:0 10px 30px rgba(0,0,0,.35)}"
   +".bqw-panel{position:fixed;right:18px;bottom:88px;width:340px;max-width:calc(100vw - 24px);height:460px;max-height:calc(100vh - 120px);display:none;flex-direction:column;background:#0b1020;color:#e8eefc;border:1px solid rgba(255,255,255,.12);border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.45)}"
   +".bqw-panel.open{display:flex}.bqw-head{padding:12px 14px;font-weight:600;background:rgba(255,255,255,.06)}"
   +".bqw-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:1.45}"
   +".bqw-msg{padding:8px 11px;border-radius:12px;max-width:85%;white-space:pre-wrap}"
   +".bqw-a{background:rgba(255,255,255,.08);align-self:flex-start}.bqw-u{background:"+ACCENT+";color:#fff;align-self:flex-end}"
   +".bqw-form{display:flex;gap:6px;padding:10px;border-top:1px solid rgba(255,255,255,.1)}"
   +".bqw-in{flex:1;padding:9px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.05);color:inherit;font-size:14px}"
   +".bqw-send{border:0;border-radius:10px;padding:0 12px;background:"+ACCENT+";color:#fff;cursor:pointer}"
   +".bqw-foot{padding:6px 12px;font-size:11px;opacity:.55;text-align:center}";
  document.head.appendChild(css);
  // Build the widget with DOM APIs. NAME and GREETING are customer-controlled
  // values, so they must never be concatenated into innerHTML or markup.
  var root=document.createElement("div");root.className="bqw";
  var btn=document.createElement("button");btn.className="bqw-btn";btn.type="button";
  btn.setAttribute("aria-label","Chat with "+NAME);btn.textContent="\u{1F4AC}";
  var panel=document.createElement("div");panel.className="bqw-panel";
  panel.setAttribute("role","dialog");panel.setAttribute("aria-label",NAME);
  var head=document.createElement("div");head.className="bqw-head";head.textContent=NAME;
  var log=document.createElement("div");log.className="bqw-log";
  var form=document.createElement("form");form.className="bqw-form";
  var input=document.createElement("input");input.className="bqw-in";input.type="text";
  input.placeholder="Type a message...";input.autocomplete="off";
  var send=document.createElement("button");send.className="bqw-send";send.type="submit";send.textContent="Send";
  var foot=document.createElement("div");foot.className="bqw-foot";foot.textContent="Powered by BQ Sqwad AI";
  form.appendChild(input);form.appendChild(send);
  panel.appendChild(head);panel.appendChild(log);panel.appendChild(form);panel.appendChild(foot);
  root.appendChild(btn);root.appendChild(panel);document.body.appendChild(root);
  function add(text,who){var el=document.createElement("div");el.className="bqw-msg bqw-"+who;el.textContent=text;log.appendChild(el);log.scrollTop=log.scrollHeight;}
  var greeted=false;
  btn.addEventListener("click",function(){panel.classList.toggle("open");if(!greeted){greeted=true;add(GREETING,"a");}});
  form.addEventListener("submit",function(e){e.preventDefault();var text=(input.value||"").trim();if(!text)return;input.value="";add(text,"u");
    var typing=document.createElement("div");typing.className="bqw-msg bqw-a";typing.textContent="...";log.appendChild(typing);
    fetch(API,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({key:KEY,contactId:cid,message:text})})
      .then(function(r){return r.json();})
      .then(function(d){typing.remove();add(d.reply||d.error||"Sorry, something went wrong.","a");})
      .catch(function(){typing.remove();add("Network error. Please try again.","a");});
  });
})();`;
}

export const Route = createFileRoute("/api/public/widget")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const key = (url.searchParams.get("key") ?? "").trim();
        const headers = {
          "content-type": "application/javascript; charset=utf-8",
          "cache-control": "public, max-age=300",
          "access-control-allow-origin": "*",
        };
        if (!key) {
          return new Response(`console.error("BQ Sqwad AI widget: missing key");`, { headers });
        }
        const { getAssistantByKey } = await import("@/lib/business-workspace.server");
        const assistant = await getAssistantByKey(key);
        if (!assistant || !assistant.enabled) {
          return new Response(`console.error("BQ Sqwad AI widget: assistant unavailable");`, {
            headers,
          });
        }
        return new Response(
          script(
            key,
            `${url.origin}/api/public/business-chat`,
            assistant.name,
            assistant.greeting,
            "#2563eb",
          ),
          { headers },
        );
      },
    },
  },
});
