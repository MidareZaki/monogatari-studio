/* CodeMirror 6 的离线入口：esbuild 打成 web/vendor/cm6.js（IIFE，暴露 window.CM6） */
import { EditorView, basicSetup } from "codemirror";
import { EditorState, Compartment, Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { undo, redo } from "@codemirror/commands";
import {
  SearchQuery,
  setSearchQuery,
  findNext,
  findPrevious,
  search,
  SearchCursor
} from "@codemirror/search";

window.CM6 = {
  EditorView,
  EditorState,
  Compartment,
  Prec,
  basicSetup,
  keymap,
  undo,
  redo,
  /* 查找：search() 负责匹配高亮，setSearchQuery 设置关键词，
     findNext / findPrevious 负责跳转（界面上自己算“第几处”）。 */
  SearchQuery,
  setSearchQuery,
  findNext,
  findPrevious,
  search,
  SearchCursor
};
