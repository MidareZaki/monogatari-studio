/* CodeMirror 6 的离线入口：esbuild 打成 web/vendor/cm6.js（IIFE，暴露 window.CM6） */
import { EditorView, basicSetup } from "codemirror";
import { EditorState, Compartment, Prec, StateField, StateEffect } from "@codemirror/state";
import { keymap, Decoration } from "@codemirror/view";
import { undo, redo, invertedEffects } from "@codemirror/commands";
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
  /* 文字样式（连载写作）：加粗 / 斜体 / 下划线 / 字体 / 颜色 —— CM6 装饰 */
  StateField,
  StateEffect,
  Decoration,
  undo,
  redo,
  invertedEffects,
  /* 查找：search() 负责匹配高亮，setSearchQuery 设置关键词，
     findNext / findPrevious 负责跳转（界面上自己算“第几处”）。 */
  SearchQuery,
  setSearchQuery,
  findNext,
  findPrevious,
  search,
  SearchCursor
};
