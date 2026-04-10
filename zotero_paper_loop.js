if (item) return; // 建议在批量模式下使用

// ============== 1. 配置区域 ==============
const CONFIG = {
    API_BASE_URL: "http://localhost:7862",
    ANALYZE_ENDPOINT: "/api/analyze",
    TAG_SUCCESS: "AI分析完成",
    TAG_ERROR: "AI分析失败",
    TIMEOUT: 600000 // 10分钟（考虑到大模型分析较慢）
};

// ============== 2. 工具函数 ==============

function showProgress(message, type = "info") {
    const pw = new Zotero.ProgressWindow();
    pw.changeHeadline("Paper Loop Agent");
    const icon = type === "success" ? "✅" : (type === "error" ? "❌" : "📄");
    pw.addDescription(`${icon} ${message}`);
    pw.show();
    pw.startCloseTimer(4000);
}

function escapeHtml(text) {
    if (!text) return "";
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

/**
 * 将后端复杂的嵌套 JSON 转换为美观的 HTML
 */
/**
 * 改进后的 HTML 格式化函数
 */
function formatReportToHTML(analysis, pdfName) {
    const sections = [
        { title: "🎯 领域分析", data: analysis.domain_analysis },
        { title: "💡 研究动机", data: analysis.motivation_analysis },
        { title: "🔬 方法分析", data: analysis.method_analysis },
        { title: "⭐ 创新评估", data: analysis.innovation_evaluation },
        { title: "🔍 批判性审查", data: analysis.critical_evaluation }
    ];

    // 内部辅助函数：处理嵌套数据
    const processValue = (val) => {
        if (val === null || val === undefined) return "";
        
        // 如果是数组，合并成字符串
        if (Array.isArray(val)) {
            return val.map(processValue).join("、");
        }
        
        // 如果是对象，递归提取其所有值，或者转为 JSON 字符串
        if (typeof val === 'object') {
            // 如果是 LLM 常用的 { "content": "...", "score": 5 } 结构，优先取 content
            if (val.content) return String(val.content);
            
            // 否则，平铺对象内容
            return Object.values(val)
                .map(v => typeof v === 'object' ? JSON.stringify(v) : String(v))
                .join(" | ");
        }
        
        return String(val);
    };

    let html = `
    <div style="font-family: -apple-system, sans-serif; line-height: 1.6; color: #333; max-width: 800px;">
        <h1 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 10px;">📄 论文 AI 分析报告</h1>
        <p style="color: #666; font-size: 0.9em;"><b>文献:</b> ${escapeHtml(pdfName)}<br><b>生成时间:</b> ${new Date().toLocaleString()}</p>
    `;

    sections.forEach(sec => {
        if (!sec.data || Object.keys(sec.data).length === 0) return;
        
        html += `<h2 style="background: #f1f8ff; padding: 8px 12px; border-left: 5px solid #3498db; margin-top: 25px; font-size: 1.2em;">${sec.title}</h2>`;
        html += `<div style="padding-left: 10px;">`;
        
        for (let [key, value] of Object.entries(sec.data)) {
            if (!value) continue;
            // 调用 processValue 处理可能的 [object Object]
            let formattedValue = processValue(value);
            
            html += `
                <div style="margin-bottom: 10px;">
                    <b style="color: #555; display: inline-block; width: 120px;">${escapeHtml(key)}:</b>
                    <span style="color: #333;">${escapeHtml(formattedValue)}</span>
                </div>`;
        }
        html += `</div>`;
    });

    if (analysis.final_report) {
        html += `
        <h2 style="background: #fff3cd; padding: 8px 12px; border-left: 5px solid #f39c12; margin-top: 25px; font-size: 1.2em;">📝 执行摘要</h2>
        <div style="background: #fafafa; padding: 15px; border: 1px solid #eee; border-radius: 6px; white-space: pre-wrap; font-style: italic; color: #444;">
            ${escapeHtml(analysis.final_report)}
        </div>
        `;
    }

    html += `
        <hr style="margin-top: 30px; border: 0; border-top: 1px solid #eee;">
        <p style="font-size: 0.8em; color: #999; text-align: center;">Powered by LangGraph Paper Agent Loop V3</p>
    </div>`;
    
    return html;
}

/**
 * 核心：调用本地 API (发送 JSON 路径)
 */
async function callPaperLoopAPI(pdfPath, outputDir) {
    const url = CONFIG.API_BASE_URL + CONFIG.ANALYZE_ENDPOINT;
    const body = JSON.stringify({
        pdf_path: pdfPath,
        output_dir: outputDir,
        save_to_zotero: true
    });

    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body
    });

    if (!response.ok) {
        const err = await response.text();
        throw new Error(`API 报错: ${response.status} - ${err}`);
    }

    return await response.json();
}

// ============== 3. 执行逻辑 ==============

(async () => {
    Zotero.debug("[Paper Loop] 脚本开始运行...");

    // 获取选中的条目
    let selectedItems = (typeof items !== 'undefined') ? items : (typeof item !== 'undefined' ? [item] : ZoteroPane.getSelectedItems());
    
    if (!selectedItems || selectedItems.length === 0) {
        showProgress("请先选择文献", "error");
        return;
    }

    let processedParents = new Set();

    for (let it of selectedItems) {
        // 自动向上寻找论文主条目
        let parentItem = it.isRegularItem() ? it : (it.parentID ? Zotero.Items.get(it.parentID) : null);
        
        if (!parentItem || !parentItem.isRegularItem()) continue;
        if (processedParents.has(parentItem.id)) continue;
        processedParents.add(parentItem.id);

        try {
            // 扫描 PDF 附件，找最早的一个
            let attachmentIDs = parentItem.getAttachments();
            let earliestPDF = null;
            let earliestTime = null;

            for (let id of attachmentIDs) {
                let att = Zotero.Items.get(id);
                if (att.isPDFAttachment()) {
                    let time = new Date(att.dateAdded).getTime();
                    if (earliestTime === null || time < earliestTime) {
                        earliestTime = time;
                        earliestPDF = att;
                    }
                }
            }

            if (!earliestPDF) {
                Zotero.debug(`[Paper Loop] 跳过 "${parentItem.getField('title')}" (无PDF)`);
                continue;
            }

            // 获取路径
            let pdfPath = await earliestPDF.getFilePathAsync();
            let outputDir = PathUtils.parent(PathUtils.normalize(pdfPath));

            showProgress(`正在分析: ${parentItem.getField('title').substring(0, 30)}...`);

            // 调用后端
            let result = await callPaperLoopAPI(pdfPath, outputDir);

            if (result.status === 'success') {
                // 创建 HTML 笔记
                let noteHTML = formatReportToHTML(result.analysis, result.pdf_name);
                let note = new Zotero.Item('note');
                note.setNote(noteHTML);
                note.parentID = parentItem.id;
                await note.saveTx();

                parentItem.addTag(CONFIG.TAG_SUCCESS);
                await parentItem.saveTx();
                showProgress("✅ 分析完成，笔记已生成", "success");
            } else {
                throw new Error(result.message || "未知分析错误");
            }

        } catch (e) {
            Zotero.debug(`[Paper Loop] 错误: ${e.message}`);
            showProgress(e.message, "error");
            
            // 为父条目打上失败标签
            parentItem.addTag(CONFIG.TAG_ERROR);
            await parentItem.saveTx();
        }
    }
})();