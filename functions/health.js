export function onRequestGet() {
  return new Response('{"ok":true}', {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
