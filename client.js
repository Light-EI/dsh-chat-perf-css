/**
 * Client half: injects one stylesheet into the page it runs in, and checks once
 * that the rule still matches something.
 *
 * Why a Client plugin and not a Host plugin:
 *   The Desktop app serves `/`, `/index.html` and `/assets/*` straight from the
 *   packaged front-end and forwards every other route to the Host, so Host-side
 *   interception of the asset bundle never reaches the Desktop window. A Client
 *   plugin runs inside that very renderer — and its `/plugins/...` bundle route
 *   *is* forwarded to the Host — so the same rule applies in the Desktop window
 *   and in the browser GUI: no second window, no other interface.
 *
 * What it changes: nothing but painting. `content-visibility: auto` lets the
 * browser skip style, layout and paint for subtrees that are off-screen, and
 * `contain-intrinsic-size: auto <size>` keeps a stable placeholder size (the
 * last rendered size is remembered once a subtree has been seen).
 *
 * Where it applies: only inside the chat column (`[data-chat-flow]`). An earlier
 * version matched the message-body class anywhere on the page, which also caught
 * markdown in the document preview, tool details, dialogs and the virtualized
 * trajectory table — inner scroll areas where a 320px placeholder makes the
 * scrollbar estimate its own length. The chat column is the only surface that
 * grows without bound, so it is the only one that needs this.
 *
 *   `data-chat-flow` appears twice in the DOM: the chat column itself
 *   (`ChatView.tsx`), and a step-process content container nested inside it
 *   (`ChatGroupSeat.tsx`). Both are the same chat surface, and a body inside the
 *   nested one is still matched through the outer anchor, so one rule covers both.
 *
 * Which class it matches: DSH builds CSS-module names in one of two shapes, and
 * both are in the wild, so both are matched:
 *   `_<local>_<hash>_<line>`  e.g. `_markdown_13jw0_5`   (≤ 0.2.2, Vite-hashed)
 *   `<hash>_<local>`          e.g. `G5Nw3G_markdown`     (0.2.3+, lightningcss)
 * 0.2.3 moved `ui-primitives` styles out of the Web shell's CSS file into module
 * metadata installed by the renderer, and with that moved the hashing from Vite
 * to lightningcss's `[hash]_[local]` pattern. The local name stayed `markdown`;
 * only its position moved.
 *
 * The old shape is anchored on token boundaries (`^` or a leading space) rather
 * than matched anywhere in the attribute: `[class*="_markdown_"]` also hits any
 * unrelated class that happens to contain that substring (`foo_markdown_bar`),
 * which would reserve a 320px placeholder for something that is not a message
 * body. Class tokens are space-separated in every DSH build (`clsx` joins with a
 * single space; `ChatGroupSeat` uses `join(' ')`), so the anchored form loses
 * nothing real.
 *
 * Lifecycle: the style tag is removed when the plugin is unloaded, through the
 * disposer registered below with `ctx.effect`.
 *
 * Until DSH 0.2.2 a second mechanism covered the paths that skip a disposer: the
 * module system swept every `style[data-plugin]` tag on invalidation, HMR
 * replacement or pruning (`removeOwnedStyles`). 0.2.3 dropped the sweep — the
 * framework now installs only the stylesheets a module's own build metadata
 * declares (`meta.stylesheets`) and never scans the DOM — so a hand-written tag
 * has to own itself. It carries `data-plugin` for readers that look for DSH's
 * convention and `data-dsh-chat-perf` as its own identity: `apply` removes any
 * earlier copy bearing that marker, so a re-materialization that runs before a
 * disposer cannot leave two copies of the rule behind.
 *
 * Styles are injected by hand rather than through `meta.stylesheets` on purpose:
 * releases before 0.2.3 ignore `meta` entirely, and they would then get no styles
 * at all. One `<style>` tag works on every release this plugin supports.
 *
 * Self-check: the rule is coupled to a generated class name, so a future release
 * that renames the local name would leave the plugin installed and silently
 * doing nothing — that already happened once, in v1.0.11. After mounting, a
 * bounded probe (at most 8 checks over ~12s, stops on the first match) warns once
 * if assistant content is rendered but nothing matches. It is a one-shot timer
 * chain, not a listener or an observer, and it stops on its own.
 */
window.__ModuleLoader__.load({
  id: 'dsh-chat-perf-css',
  factory() {
    // Body selector without the ancestor. The rule needs the `[data-chat-flow]`
    // scope; the probe below runs from one column and only wants the body part,
    // where the leading anchor would otherwise require a nested anchor.
    const BODY = ':is([class^="_markdown_"], [class*=" _markdown_"], [class$="_markdown"], [class*="_markdown "])'
      + ':not([class*="_icon"]):not(svg)';

    const RULES = [
      '/* dsh-chat-perf-css: off-screen message bodies skip style, layout and paint */',
      // Two exclusions, both verified against the installed front-end bundle:
      //   `:not([class*="_icon"])` — the file-type icon component also carries a
      //   `markdown` class (the ".md" file icon), always together with an `icon`
      //   class, in either naming shape (`_icon_1wejo_1`, `yX2x5q_icon`). Without
      //   this, off-screen attachment icons would reserve a 320px placeholder box.
      //   `:not(svg)` — that icon class is applied to the <svg> element itself.
      // v1.0.5 dropped the per-formula rule (`.katex-display` + `auto 90px`): the
      // placeholder is far below the real height of a display formula, so every
      // reveal rewrote the document height and scroll anchoring chained those
      // rewrites together — dragging a formula-heavy conversation could freeze for
      // tens of seconds. One coarse rule stays; what it no longer covers is
      // scrolling *inside* a single enormous message (documented as a known limit).
      '[data-chat-flow] ' + BODY + '{content-visibility:auto;contain-intrinsic-size:auto 320px}',
    ].join('\n');

    // One probe chain per page. Module scope, so a re-materialized `apply` can
    // cancel a chain that started before the previous disposer ran.
    let probeTimer = 0;

    function startProbe(tag) {
      clearTimeout(probeTimer);
      let tries = 0;
      const tick = () => {
        probeTimer = 0;
        // Unloaded, or replaced by a newer `apply`: the tag is gone, stop quietly.
        if (!tag.isConnected) return;
        const column = document.querySelector('[data-chat-flow]');
        if (column) {
          // Cheap path first: one match means the rule works, and there is nothing
          // left to check.
          if (column.querySelector(BODY)) return;
          // Nothing matched. Only warn when assistant-side content is actually on
          // screen: an empty session, or a draft with no reply yet, renders no
          // assistant body and must not be reported. `data-chat-flow-kind` exists
          // in every release this plugin supports (0.2.2 and 0.3.x alike).
          const hasAssistant = column.querySelector(
            '[data-chat-flow-kind]:not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"])',
          );
          if (hasAssistant && column.textContent.trim().length > 200) {
            // Once per page, even across HMR reloads.
            if (!window.__dshChatPerfWarned) {
              window.__dshChatPerfWarned = true;
              console.warn(
                '[dsh-chat-perf-css] Chat content is rendered but no message body matches the rule — '
                + 'DSH may have renamed the markdown class, so this plugin is doing nothing. '
                + 'See README "装完怎么确认".',
              );
            }
            return;
          }
        }
        if (++tries < 8) probeTimer = setTimeout(tick, 1500);
      };
      probeTimer = setTimeout(tick, 1500);
    }

    return {
      apply(ctx) {
        // The module system can execute a bundle in a realm with no document (0.2.3 made the
        // main realm explicitly carrier-agnostic). A page effect has nothing to do there.
        if (typeof document === 'undefined') return;

        // One tag per page: a re-materialized module may run before any disposer.
        for (const stale of document.querySelectorAll('style[data-dsh-chat-perf]')) stale.remove();

        const tag = document.createElement('style');
        tag.setAttribute('data-plugin', 'dsh-chat-perf-css');
        tag.setAttribute('data-dsh-chat-perf', '');
        tag.textContent = RULES;
        document.head.append(tag);

        startProbe(tag);

        // Remove the tag when the plugin is unloaded, and stop the probe with it:
        // a chain that outlived its rule would otherwise warn about a rule that was
        // removed on purpose.
        if (ctx && typeof ctx.effect === 'function') {
          ctx.effect(() => () => {
            clearTimeout(probeTimer);
            probeTimer = 0;
            tag.remove();
          });
        }
      },
    };
  },
});
