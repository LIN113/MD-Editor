<script lang="ts">
  import { onMount } from "svelte";
  import { EditorState } from "@codemirror/state";
  import {
    crosshairCursor,
    drawSelection,
    dropCursor,
    EditorView,
    highlightActiveLineGutter,
    highlightActiveLine,
    highlightSpecialChars,
    keymap,
    lineNumbers,
    rectangularSelection,
  } from "@codemirror/view";
  import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
  import { openSearchPanel, searchKeymap } from "@codemirror/search";
  import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
  import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
  import { languages } from "@codemirror/language-data";

  let { value, onChange, onCursor, onScrollLine } = $props<{
    value: string;
    onChange: (value: string) => void;
    onCursor: (line: number, column: number) => void;
    onScrollLine: (line: number) => void;
  }>();

  let host: HTMLDivElement;
  let view: EditorView | null = null;
  let applyingExternal = false;

  const editorTheme = EditorView.theme({
    "&": {
      height: "100%",
      color: "var(--text-primary)",
      backgroundColor: "var(--surface-editor)",
      fontSize: "14.5px",
    },
    ".cm-content": {
      padding: "30px clamp(26px, 4vw, 58px) 120px",
      caretColor: "var(--accent)",
      fontFamily: '"Cascadia Code", "SFMono-Regular", Consolas, monospace',
      lineHeight: "1.68",
      width: "100%",
    },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: '"Cascadia Code", "SFMono-Regular", Consolas, monospace',
    },
    ".cm-gutters": {
      paddingTop: "30px",
      borderRight: "0",
      backgroundColor: "var(--surface-editor)",
      color: "var(--text-tertiary)",
      fontSize: "12px",
    },
    ".cm-gutterElement": { minWidth: "44px", padding: "0 12px 0 8px" },
    ".cm-activeLineGutter": { color: "var(--accent)", backgroundColor: "transparent" },
    ".cm-line": { padding: "0 2px" },
    ".cm-activeLine": { backgroundColor: "var(--active-line)" },
    ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
      backgroundColor: "var(--selection)",
    },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
    ".cm-panels": {
      backgroundColor: "var(--surface-elevated)",
      color: "var(--text-primary)",
      borderBottom: "1px solid var(--border)",
      padding: "8px",
    },
    ".cm-panels input": {
      backgroundColor: "var(--surface-input)",
      color: "var(--text-primary)",
      border: "1px solid var(--border-strong)",
      borderRadius: "7px",
      padding: "5px 8px",
    },
    ".cm-panels button": {
      border: "0",
      borderRadius: "7px",
      backgroundColor: "var(--surface-control)",
      color: "var(--text-primary)",
      padding: "5px 8px",
    },
    ".cm-tooltip": {
      backgroundColor: "var(--surface-elevated)",
      color: "var(--text-primary)",
      border: "1px solid var(--border)",
      borderRadius: "8px",
      boxShadow: "var(--shadow-popover)",
    },
    "&.cm-focused": { outline: "none" },
  });

  function emitScrollLine() {
    if (!view) return;
    const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
    onScrollLine(view.state.doc.lineAt(block.from).number);
  }

  onMount(() => {
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          highlightSpecialChars(),
          lineNumbers(),
          history(),
          drawSelection(),
          dropCursor(),
          rectangularSelection(),
          crosshairCursor(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          bracketMatching(),
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          EditorView.lineWrapping,
          keymap.of([...defaultKeymap, ...searchKeymap, ...historyKeymap, indentWithTab]),
          editorTheme,
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !applyingExternal) onChange(update.state.doc.toString());
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const line = update.state.doc.lineAt(head);
              onCursor(line.number, head - line.from + 1);
            }
          }),
        ],
      }),
    });
    view.scrollDOM.addEventListener("scroll", emitScrollLine, { passive: true });
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    onCursor(line.number, 1);

    return () => {
      view?.scrollDOM.removeEventListener("scroll", emitScrollLine);
      view?.destroy();
      view = null;
    };
  });

  $effect(() => {
    const next = value;
    if (!view || next === view.state.doc.toString()) return;
    applyingExternal = true;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    applyingExternal = false;
  });

  export function focus() {
    view?.focus();
  }

  export function showSearch(replace = false) {
    if (!view) return;
    openSearchPanel(view);
    if (replace)
      requestAnimationFrame(() =>
        host.querySelector<HTMLInputElement>('[name="replace"]')?.focus(),
      );
  }

  export function scrollToLine(lineNumber: number) {
    if (!view || lineNumber < 1 || lineNumber > view.state.doc.lines) return;
    view.dispatch({
      effects: EditorView.scrollIntoView(view.state.doc.line(lineNumber).from, { y: "start" }),
    });
  }
</script>

<div class="editor-host" bind:this={host}></div>

<style>
  .editor-host {
    height: 100%;
    min-width: 0;
    overflow: hidden;
  }
</style>
