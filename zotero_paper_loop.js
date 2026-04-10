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
 * 优化后的 HTML 报告生成函数
 */
function formatReportToHTML(reportData, pdfName) {
    // 颜色配置（直接定义，不再使用变量）
    const colors = {
        primary: "#2c3e50",
        accent: "#3498db",
        bgLight: "#f1f5f9",
        border: "#edf2f7",
        text: "#333333",
        gray: "#64748b"
    };

    const renderValue = (value) => {
        if (Array.isArray(value)) {
            if (value.length === 0) return '<span style="color:#cbd5e1; font-style:italic;">N/A</span>';
            return `<ul style="margin: 5px 0; padding-left: 20px;">${value.map(item => `<li style="margin-bottom:4px;">${item}</li>`).join('')}</ul>`;
        }
        if (typeof value === 'object' && value !== null) {
            return Object.entries(value).map(([subKey, subVal]) => `
                <div style="margin-top: 8px; padding-left: 10px; border-left: 2px solid #e2e8f0;">
                    <strong style="font-size: 0.85rem; color: #475569;">${subKey}:</strong>
                    <div style="font-size: 0.95rem;">${renderValue(subVal)}</div>
                </div>
            `).join('');
        }
        return value || '<span style="color:#cbd5e1; font-style:italic;">未提供</span>';
    };

    let sectionsHtml = '';
    for (const [sectionName, content] of Object.entries(reportData)) {
        if (sectionName.endsWith('final_report') || sectionName.endsWith('execution_log')) continue;

        const cleanTitle = sectionName.replace(/:$/, '');
        
        // 使用简单的块状布局代替 Grid
        let itemsHtml = '';
        if (typeof content === 'object' && content !== null) {
            itemsHtml = Object.entries(content).map(([key, val]) => `
                <div style="background: #ffffff; padding: 12px; border-bottom: 1px solid ${colors.border};">
                    <div style="font-weight: 600; font-size: 0.85rem; color: ${colors.gray}; margin-bottom: 4px;">${key}</div>
                    <div style="font-size: 1rem; color: ${colors.text};">${renderValue(val)}</div>
                </div>
            `).join('');
        }

        sectionsHtml += `
            <div style="margin-bottom: 25px; border: 1px solid ${colors.border}; border-radius: 6px; overflow: hidden;">
                <div style="background: ${colors.bgLight}; padding: 10px 15px; font-weight: bold; color: ${colors.primary}; border-bottom: 1px solid ${colors.border};">
                    <span style="color: ${colors.accent}; margin-right: 8px;">●</span>${cleanTitle}
                </div>
                <div>${itemsHtml}</div>
            </div>
        `;
    }

    // 返回纯净的 HTML 片段，不再包裹 html/body
    return `
        <div style="font-family: sans-serif; max-width: 100%; color: ${colors.text}; line-height: 1.6;">
            <header style="border-bottom: 2px solid ${colors.primary}; margin-bottom: 20px; padding-bottom: 10px;">
                <div style="font-size: 0.75rem; color: #7f8c8d; background: #eee; display: inline-block; padding: 2px 8px; border-radius: 4px;">源文件: ${pdfName}</div>
                <h1 style="color: ${colors.primary}; margin: 10px 0; font-size: 1.6rem;">${reportData["基本信息"]?.["标题"] || "文献分析报告"}</h1>
            </header>
            ${sectionsHtml}
        </div>
    `;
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