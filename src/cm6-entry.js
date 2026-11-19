/* CodeMirror 6 的离线入口：esbuild 打成 web/vendor/cm6.js（IIFE，暴露 window.CM6） */
import { EditorView, basicSetup } from "codemirror";
import { EditorState, Compartment } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { undo, redo } from "@codemirror/commands";

window.CM6 = {
  EditorView,
  EditorState,
  Compartment,
  basicSetup,
  keymap,
  undo,
  redo
};
