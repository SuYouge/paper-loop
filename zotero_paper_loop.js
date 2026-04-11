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
    if (text === null || text === undefined) return "";

    // 处理对象和数组
    if (typeof text === 'object') {
        try {
            text = JSON.stringify(text);
        } catch (e) {
            text = String(text);
        }
    }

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

    const renderValue = (value, depth = 0) => {
        // 防止递归过深
        if (depth > 5) {
            return '<span style="color:#94a3b8; font-style:italic;">[数据过深]</span>';
        }

        if (Array.isArray(value)) {
            if (value.length === 0) return '<span style="color:#cbd5e1; font-style:italic;">空数组</span>';
            return `<ul style="margin: 5px 0; padding-left: 20px;">${value.map(item => `<li style="margin-bottom:4px;">${renderValue(item, depth + 1)}</li>`).join('')}</ul>`;
        }

        if (typeof value === 'object' && value !== null) {
            // 检查是否为空对象
            const entries = Object.entries(value);
            if (entries.length === 0) {
                return '<span style="color:#cbd5e1; font-style:italic;">空对象</span>';
            }

            // 对于深层嵌套的对象，使用更紧凑的显示方式
            if (depth > 2) {
                return entries.map(([key, val]) => `
                    <div style="margin: 4px 0;">
                        <span style="font-weight: 600; font-size: 0.85rem; color: #475569; margin-right: 8px;">${key}:</span>
                        <span style="font-size: 0.95rem;">${renderValue(val, depth + 1)}</span>
                    </div>
                `).join('');
            }

            return entries.map(([key, val]) => `
                <div style="margin-top: 8px; padding-left: 10px; border-left: 2px solid #e2e8f0;">
                    <strong style="font-size: 0.85rem; color: #475569;">${key}:</strong>
                    <div style="font-size: 0.95rem; margin-top: 4px;">${renderValue(val, depth + 1)}</div>
                </div>
            `).join('');
        }

        // 处理字符串值，如果太长就截断
        if (typeof value === 'string') {
            if (value.length > 200) {
                return `<span title="${escapeHtml(value)}">${escapeHtml(value.substring(0, 200))}...</span>`;
            }
            return escapeHtml(value);
        }

        // 处理数字、布尔值等
        return escapeHtml(String(value)) || '<span style="color:#cbd5e1; font-style:italic;">未提供</span>';
    };

    /**
     * 专门处理表格分析数据的渲染函数
     */
    const renderTableAnalysis = (tableData) => {
        // 如果表格数据为空或不是对象，使用默认渲染
        if (!tableData || typeof tableData !== 'object') {
            return `<div style="padding: 20px; color: #64748b; font-style: italic;">表格分析数据不可用</div>`;
        }

        const entries = Object.entries(tableData);
        if (entries.length === 0) {
            return `<div style="padding: 20px; color: #64748b; font-style: italic;">表格分析数据为空</div>`;
        }

        // 针对表格分析的常见字段进行特殊处理
        let html = '';

        for (const [key, value] of entries) {
            const displayKey = {
                'table_type': '表格类型',
                'key_data': '关键数据',
                'role_in_paper': '在论文中的作用',
                'summary': '总结',
                'table_count': '表格数量',
                'analysis': '分析结果'
            }[key] || key;

            html += `
                <div style="background: #ffffff; padding: 15px; border-bottom: 1px solid #edf2f7;">
                    <div style="font-weight: 600; font-size: 0.9rem; color: #475569; margin-bottom: 8px;">
                        ${displayKey}
                    </div>
                    <div style="font-size: 1rem; color: #333333;">
            `;

            // 特殊处理不同类型的值
            if (key === 'key_data' && Array.isArray(value)) {
                // 关键数据通常是一个数组，可能包含多个数据点
                html += `<ul style="margin: 5px 0; padding-left: 20px;">`;
                for (const item of value) {
                    html += `<li style="margin-bottom: 6px;">${renderValue(item)}</li>`;
                }
                html += `</ul>`;
            } else if (key === 'table_type' && typeof value === 'string') {
                // 表格类型，可能加个图标
                const icon = value.includes('结果') ? '📊' :
                            value.includes('对比') ? '⚖️' :
                            value.includes('统计') ? '📈' : '📋';
                html += `${icon} ${escapeHtml(value)}`;
            } else {
                // 默认渲染
                html += renderValue(value);
            }

            html += `</div></div>`;
        }

        return html;
    };

    let sectionsHtml = '';
    for (const [sectionName, content] of Object.entries(reportData)) {
        if (sectionName.endsWith('final_report') || sectionName.endsWith('execution_log')) continue;

        const cleanTitle = sectionName.replace(/:$/, '');

        // 使用简单的块状布局代替 Grid
        let itemsHtml = '';
        if (typeof content === 'object' && content !== null) {
            // 特殊处理表格分析部分
            if (sectionName === 'table_analysis') {
                itemsHtml = renderTableAnalysis(content);
            } else {
                itemsHtml = Object.entries(content).map(([key, val]) => `
                    <div style="background: #ffffff; padding: 12px; border-bottom: 1px solid ${colors.border};">
                        <div style="font-weight: 600; font-size: 0.85rem; color: ${colors.gray}; margin-bottom: 4px;">${key}</div>
                        <div style="font-size: 1rem; color: ${colors.text};">${renderValue(val)}</div>
                    </div>
                `).join('');
            }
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