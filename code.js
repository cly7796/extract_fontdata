"use strict";
/// <reference types="@figma/plugin-typings" />
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
figma.showUI(__html__, { height: 400 });
// プラグイン起動時
(() => {
    // selectboxの初期値の設定
    const initialTarget = figma.currentPage.selection.length > 0 ? 'layer' : 'page';
    figma.ui.postMessage({ type: 'init', target: initialTarget });
})();
/**
 * 指定したノードツリーの中からすべてのテキストノードを取得
 */
function collectAllTextNodes(node) {
    const results = [];
    // ノードの種類がテキストノードの場合は取得
    if (node.type === 'TEXT') {
        results.push(node);
    }
    // 対象のノードに下層がある場合同様に取得
    if ('children' in node) {
        for (const child of node.children) {
            results.push(...collectAllTextNodes(child));
        }
    }
    return results;
}
// UIからデータを受け取ったときの処理
figma.ui.onmessage = (msg) => {
    // フォント情報抽出の場合
    if (msg.type === 'enter') {
        // 使用しているフォント情報の保存先
        // キーにフォントファミリー名、値にウェイトとフォントサイズを格納
        const fontUsageMap = new Map();
        try {
            // 対象のテキストノードの格納先
            const allTextNodes = [];
            // 抽出対象を現在のページに設定
            let targetNode = figma.currentPage.children;
            // 「現在選択しているレイヤー」を選択している場合、抽出対象を変更
            if (msg.target === 'layer' && figma.currentPage.selection.length > 0)
                targetNode = figma.currentPage.selection;
            // 抽出対象内のすべてのノードを対象にテキストノードを取得
            for (const node of targetNode) {
                allTextNodes.push(...collectAllTextNodes(node));
            }
            // 取得した各テキストノードのフォント情報の調査
            for (const textNode of allTextNodes) {
                // // フォントが見つからない場合 または テキストノード内にテキストがない場合はスキップ
                // if (textNode.hasMissingFont || !textNode.characters) continue;
                // テキストノード内にテキストがない場合はスキップ
                if (!textNode.characters)
                    continue;
                // 現在のテキストノードのテキストを1文字ずつ調査
                for (let i = 0; i < textNode.characters.length; i++) {
                    let fontName;
                    let fontSize;
                    try {
                        // 対象の1文字のフォント情報と文字サイズを取得
                        fontName = textNode.getRangeFontName(i, i + 1);
                        fontSize = textNode.getRangeFontSize(i, i + 1);
                    }
                    catch (_a) {
                        continue;
                    }
                    // 対象の1文字のフォントファミリーとウェイトを取得
                    const family = fontName.family;
                    const style = fontName.style;
                    // 管理用のMapオブジェクトにまだ追加していないフォントファミリーの場合、要素を追加
                    if (!fontUsageMap.has(family)) {
                        fontUsageMap.set(family, {
                            styles: new Set(),
                            sizes: new Set(),
                        });
                    }
                    // 該当のフォントファミリーにウェイトとフォントサイズを追加
                    const entry = fontUsageMap.get(family);
                    entry.styles.add(style);
                    entry.sizes.add(fontSize);
                }
            }
            // Mapオブジェクトを連想配列形式に変換
            const result = Array.from(fontUsageMap.entries()).map(([family, { styles, sizes }]) => ({
                family,
                weight: Array.from(styles),
                size: Array.from(sizes).sort((a, b) => a - b),
            }));
            // テキストノード毎の詳細情報を整理
            const textNodeDetails = allTextNodes.map(node => {
                const fontInfoList = [];
                for (let i = 0; i < node.characters.length; i++) {
                    try {
                        const fontName = node.getRangeFontName(i, i + 1);
                        const fontSize = node.getRangeFontSize(i, i + 1);
                        fontInfoList.push({
                            family: fontName.family,
                            style: fontName.style,
                            size: fontSize,
                        });
                    }
                    catch (_a) { }
                }
                return {
                    id: node.id,
                    fontInfoList,
                };
            });
            // 対象ノードIDリスト
            const targetNodeIds = targetNode.map(n => n.id);
            // フォント情報の保存
            const g = globalThis;
            g._fontExtractCache = {
                textNodeDetails,
                targetNodeIds,
                targetType: msg.target,
            };
            // 結果の出力
            figma.ui.postMessage({
                type: 'result',
                data: result,
            });
        }
        catch (error) {
            console.error("エラー:", error);
            figma.notify("エラーが発生しました。コンソールをご確認ください。");
            figma.closePlugin();
        }
    }
    // 抽出結果から選択した場合
    if (msg.type === 'select') {
        const g = globalThis;
        if (typeof g._fontExtractCache === 'undefined')
            g._fontExtractCache = {};
        const cache = g._fontExtractCache;
        // 保持しているフォントデータがない場合は終了
        if (!cache.textNodeDetails || !cache.targetNodeIds || !cache.targetType)
            return;
        // 対象ノードIDリスト
        const targetNodeIds = cache.targetNodeIds;
        (() => __awaiter(void 0, void 0, void 0, function* () {
            const nodes = (yield Promise.all(targetNodeIds.map(id => figma.getNodeByIdAsync(id)))).filter(n => n && n.type !== 'DOCUMENT');
            let allTextNodes = [];
            for (const node of nodes)
                allTextNodes.push(...collectAllTextNodes(node));
            // 条件に合うノードを抽出
            const matched = allTextNodes.filter(node => {
                try {
                    const len = node.characters.length;
                    for (let i = 0; i < len; i++) {
                        const fontName = node.getRangeFontName(i, i + 1);
                        const fontSize = node.getRangeFontSize(i, i + 1);
                        if ((!msg.family || fontName.family === msg.family) &&
                            (!msg.weight || fontName.style === msg.weight) &&
                            (!msg.size || fontSize === msg.size)) {
                            return true;
                        }
                    }
                }
                catch (_a) { }
                return false;
            });
            figma.currentPage.selection = matched;
            if (matched.length > 0) {
                figma.notify(`${matched.length}件のレイヤーを選択しました`);
            }
            else {
                figma.notify(`条件に一致するレイヤーが見つかりませんでした。`);
            }
        }))();
    }
};
