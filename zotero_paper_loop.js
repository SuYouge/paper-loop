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
 * 格式化分析报告为清晰易读的 HTML
 * 优化段落结构，提升可读性
 */
/**
 * 将 JSON 报告转换为格式化的 HTML 字符串
 * @param {Object} reportData - 你的 JSON 报告对象
 * @param {string} pdfName - PDF 文件名称
 * @returns {string} - 完整的 HTML 字符串
 */
function formatReportToHTML(reportData, pdfName) {
    // 辅助函数：处理值（字符串、数组或嵌套对象）
    const renderValue = (value) => {
        if (Array.isArray(value)) {
            if (value.length === 0) return '<span class="empty">N/A</span>';
            return `<ul>${value.map(item => `<li>${item}</li>`).join('')}</ul>`;
        }
        if (typeof value === 'object' && value !== null) {
            return Object.entries(value).map(([subKey, subVal]) => `
                <div class="sub-section">
                    <span class="sub-key">${subKey}:</span>
                    <div class="sub-value">${renderValue(subVal)}</div>
                </div>
            `).join('');
        }
        return value || '<span class="empty">未提供</span>';
    };

    // 样式表
    const styles = `
        <style>
            :root { --primary: #2c3e50; --accent: #3498db; --bg: #f8f9fa; --text: #333; }
            .report-container { font-family: 'Inter', system-ui, sans-serif; max-width: 900px; margin: 20px auto; color: var(--text); line-height: 1.6; background: white; padding: 40px; border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
            header { border-bottom: 2px solid var(--primary); margin-bottom: 30px; padding-bottom: 10px; }
            .pdf-tag { font-size: 0.85rem; color: #7f8c8d; background: #eee; padding: 2px 8px; border-radius: 4px; }
            h1 { color: var(--primary); margin-top: 10px; font-size: 1.8rem; }
            .section { margin-bottom: 25px; border: 1px solid #edf2f7; border-radius: 6px; overflow: hidden; }
            .section-title { background: #f1f5f9; padding: 10px 15px; font-weight: bold; color: var(--primary); border-bottom: 1px solid #edf2f7; display: flex; align-items: center; }
            .section-title::before { content: "●"; color: var(--accent); margin-right: 10px; font-size: 0.8rem; }
            .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1px; background: #edf2f7; }
            .item { background: white; padding: 15px; }
            .item-key { font-weight: 600; font-size: 0.9rem; color: #64748b; margin-bottom: 5px; display: block; }
            .item-value { font-size: 1rem; }
            ul { margin: 5px 0; padding-left: 20px; }
            li { margin-bottom: 4px; }
            .sub-section { margin-top: 8px; padding-left: 10px; border-left: 2px solid #e2e8f0; }
            .sub-key { font-size: 0.85rem; font-weight: bold; color: #475569; }
            .empty { color: #cbd5e1; font-style: italic; }
            @media (max-width: 600px) { .report-container { padding: 15px; } .grid { grid-template-columns: 1fr; } }
        </style>
    `;

    // 核心逻辑：遍历 JSON 顶级分类
    let sectionsHtml = '';
    for (const [sectionName, content] of Object.entries(reportData)) {
        // 兼容你 JSON 中可能的冒号（如 "学术谱系分析:"）
        const cleanTitle = sectionName.replace(/:$/, '');
        if (sectionName.endsWith('final_report')) continue; // 跳过 final_report 字段
        sectionsHtml += `
            <div class="section">
                <div class="section-title">${cleanTitle}</div>
                <div class="grid">
                    ${Object.entries(content).map(([key, val]) => `
                        <div class="item">
                            <span class="item-key">${key}</span>
                            <div class="item-value">${renderValue(val)}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>分析报告 - ${reportData["基本信息"]?.["标题"] || "未命名"}</title>
            ${styles}
        </head>
        <body>
            <div class="report-container">
                <header>
                    <span class="pdf-tag">源文件: ${pdfName}</span>
                    <h1>${reportData["基本信息"]?.["标题"] || "文献分析报告"}</h1>
                </header>
                ${sectionsHtml}
            </div>
        </body>
        </html>
    `;
}
// function formatReportToHTML(analysis, pdfName) {
//     // 字段名中文映射表 - 匹配 response_format.json 结构
//     const FIELD_LABELS = {
//         // 基本信息
//         "标题": "标题",
//         "作者": "作者",
//         "发表年份": "发表年份",
//         "期刊": "期刊",
//         "学科分类": "学科分类",
//         "声称的贡献": "声称的贡献",
//         // 学术谱系分析
//         "核心理论基础": "核心理论基础",
//         "所属流派或研究范式": "所属流派或研究范式",
//         "关键参考文献线索": "关键参考文献线索",
//         "总结评述": "总结评述",
//         // 研究动机
//         "研究动机": "研究动机",
//         "科学痛点": "科学痛点",
//         "问题存在性与迫切性": "问题存在性与迫切性",
//         "存在性": "存在性",
//         "迫切性": "迫切性",
//         // 研究方法
//         "核心方法": "核心方法",
//         "实验环境": "实验环境",
//         "基线模型": "基线模型",
//         "核心指标": "核心指标",
//         // 创新点评估
//         "作者声明的创新点": "作者声明的创新点",
//         "实际采用的方法": "实际采用的方法",
//         "创新性评估": "创新性评估",
//         // 批判性审查
//         "潜在弱点": "潜在弱点",
//         "局限性": "局限性",
//         // 保留英文键的映射（向后兼容）
//         "research_field": "研究领域",
//         "field": "所属领域",
//         "subfield": "细分方向",
//         "domain": "学科分类",
//         "techniques": "关键技术",
//         "keywords": "关键词",
//         "related_work": "相关工作",
//         "academic_lineage": "学术谱系",
//         "positioning": "学术定位",
//         "problem": "核心问题",
//         "research_problem": "研究问题",
//         "background": "研究背景",
//         "gap": "研究空白",
//         "contribution": "主要贡献",
//         "research_questions": "研究问题",
//         "objectives": "研究目标",
//         "significance": "研究意义",
//         "methodology": "方法论",
//         "method": "研究方法",
//         "approach": "研究路径",
//         "innovation": "方法创新",
//         "technical_details": "技术细节",
//         "experiments": "实验设计",
//         "experiment_setup": "实验设置",
//         "results": "主要结果",
//         "evaluation": "评估方法",
//         "datasets": "数据集",
//         "metrics": "评价指标",
//         "novelty_score": "创新性评分",
//         "significance_score": "重要性评分",
//         "technical_novelty": "技术创新点",
//         "theoretical_contribution": "理论贡献",
//         "practical_impact": "实际影响",
//         "novelty_aspects": "创新点",
//         "comparison": "与相关工作对比",
//         "advantages": "优势",
//         "strengths": "优势",
//         "weaknesses": "不足之处",
//         "questions": "待解答问题",
//         "concerns": "关注点",
//         "future_work": "未来工作",
//         "improvements": "改进建议",
//         "reproducibility": "可复现性",
//         "ethical_concerns": "伦理考量"
//     };

//     // 判断内容类型
//     const detectContentType = (val) => {
//         if (val === null || val === undefined) return "empty";
//         if (Array.isArray(val)) {
//             if (val.length === 0) return "empty";
//             // 判断是简单列表还是复杂对象列表
//             if (typeof val[0] === 'object' && val[0] !== null) return "object_list";
//             return "simple_list";
//         }
//         if (typeof val === 'object') {
//             if (val.score !== undefined || val.rating !== undefined) return "scored";
//             if (val.content || val.description || val.summary) return "structured";
//             return "object";
//         }
//         if (typeof val === 'string') {
//             if (val.length < 50) return "short_text";
//             if (val.includes('\n') || val.includes('。') || val.length > 200) return "long_text";
//             return "medium_text";
//         }
//         return "other";
//     };

//     // 处理带评分的内容
//     const renderScoredContent = (val) => {
//         const score = val.score || val.rating || val.评分;
//         const content = val.content || val.description || val.summary || val.text || val.内容;
//         let html = '';
//         if (score !== undefined) {
//             const scoreColor = score >= 8 ? '#27ae60' : score >= 6 ? '#f39c12' : '#e74c3c';
//             html += `<span style="display: inline-block; background: ${scoreColor}; color: white; padding: 2px 10px; border-radius: 12px; font-weight: bold; font-size: 0.9em; margin-right: 10px;">${score}/10</span>`;
//         }
//         if (content) {
//             html += `<span>${escapeHtml(String(content))}</span>`;
//         } else {
//             // 如果没有 content 字段，渲染其他字段
//             const otherFields = Object.entries(val).filter(([k]) => !['score', 'rating', '评分'].includes(k));
//             if (otherFields.length > 0) {
//                 html += otherFields.map(([k, v]) => escapeHtml(String(v))).join(' ');
//             }
//         }
//         return html;
//     };

//     // 处理结构化对象
//     const renderStructuredObject = (val) => {
//         const content = val.content || val.description || val.summary || val.text || val.内容 || val.value;
//         if (content) return escapeHtml(String(content));

//         // 渲染所有字段
//         return Object.entries(val)
//             .filter(([k]) => !['score', 'rating'].includes(k))
//             .map(([k, v]) => {
//                 if (typeof v === 'object') return renderValue(v);
//                 return `<span style="color: #555;">${FIELD_LABELS[k] || k}:</span> ${escapeHtml(String(v))}`;
//             })
//             .join('<br>');
//     };

//     // 处理列表 - 支持多级嵌套
//     const renderList = (arr, isNumbered = false, level = 0) => {
//         if (arr.length === 0) return '';
//         const tag = isNumbered ? 'ol' : 'ul';
//         const indent = 15 + (level * 15);
//         let html = `<${tag} style="margin: 8px 0; padding-left: ${indent}px; list-style-position: outside;">`;
//         arr.forEach(item => {
//             if (typeof item === 'string' && item.includes('\n')) {
//                 // 处理包含换行的列表项
//                 const lines = item.split('\n').map(l => l.trim()).filter(l => l);
//                 let itemContent = '';
//                 let subList = [];
//                 let inSubList = false;

//                 for (let line of lines) {
//                     // 检测子列表项
//                     if (line.match(/^(\d+[).）])\s+(.+)$/)) {
//                         const match = line.match(/^(\d+[).）])\s+(.+)$/);
//                         subList.push(match[2].trim());
//                         inSubList = true;
//                     } else if (line.match(/^[-•*]\s+(.+)$/)) {
//                         const match = line.match(/^[-•*]\s+(.+)$/);
//                         subList.push(match[1].trim());
//                         inSubList = true;
//                     } else {
//                         if (inSubList && subList.length > 0) {
//                             itemContent += renderList(subList, false, level + 1);
//                             subList = [];
//                         }
//                         inSubList = false;
//                         itemContent += renderValue(line);
//                     }
//                 }
//                 if (subList.length > 0) {
//                     itemContent += renderList(subList, false, level + 1);
//                 }
//                 html += `<li style="margin-bottom: 10px; line-height: 1.8;">${itemContent}</li>`;
//             } else {
//                 // 普通列表项
//                 const itemHtml = renderValue(item);
//                 if (itemHtml) {
//                     html += `<li style="margin-bottom: 8px; line-height: 1.8;">${itemHtml}</li>`;
//                 }
//             }
//         });
//         html += `</${tag}>`;
//         return html;
//     };

//     // 通用值渲染
//     const renderValue = (val) => {
//         const type = detectContentType(val);

//         switch (type) {
//             case "empty":
//                 return '';
//             case "scored":
//                 return renderScoredContent(val);
//             case "structured":
//                 return renderStructuredObject(val);
//             case "object":
//                 // 特殊处理嵌套对象，如 "问题存在性与迫切性"
//                 if (val['存在性'] !== undefined || val['迫切性'] !== undefined) {
//                     let html = '<div style="margin-left: 10px;">';
//                     for (let [k, v] of Object.entries(val)) {
//                         const subLabel = FIELD_LABELS[k] || k;
//                         const subContent = renderValue(v);
//                         if (subContent) {
//                             html += `<div style="margin: 8px 0;"><span style="font-weight: 500; color: #666;">${escapeHtml(subLabel)}:</span> ${subContent}</div>`;
//                         }
//                     }
//                     html += '</div>';
//                     return html;
//                 }
//                 return renderStructuredObject(val);
//             case "object_list":
//                 return renderList(val, false, 0);
//             case "simple_list":
//                 // 检查列表项是否包含多行文本（可能有嵌套列表）
//                 return renderListWithNestedContent(val);
//             case "long_text":
//                 // 长文本分段显示
//                 return `<div style="text-align: justify; line-height: 1.8; color: #444;">${formatParagraphs(val)}</div>`;
//             case "medium_text":
//             case "short_text":
//             default:
//                 // 即使是短文本，也要检查是否包含列表格式
//                 const strVal = String(val);
//                 if (strVal.includes('\n') && (strVal.match(/^\s*[-•*]\s/m) || strVal.match(/^\s*\d+[).）]\s/m))) {
//                     return `<div style="text-align: justify; line-height: 1.8; color: #444;">${formatParagraphs(strVal)}</div>`;
//                 }
//                 return escapeHtml(strVal);
//         }
//     };

//     // 处理包含嵌套内容的列表
//     const renderListWithNestedContent = (arr) => {
//         if (arr.length === 0) return '';

//         let html = '<ul style="margin: 10px 0; padding-left: 20px; list-style-position: outside;">';

//         arr.forEach(item => {
//             if (typeof item !== 'string') {
//                 // 非字符串项，递归渲染
//                 html += `<li style="margin-bottom: 10px; line-height: 1.8;">${renderValue(item)}</li>`;
//                 return;
//             }

//             // 检查是否包含子列表
//             const lines = item.split('\n').map(l => l.trim());
//             if (lines.length <= 1) {
//                 // 单行项
//                 const formattedItem = item.replace(/\[(\d+(?:\s*,\s*\d+)*|\d+-\d+)\]/g,
//                     '<span style="color: #3498db; font-weight: 500;">[$1]</span>');
//                 html += `<li style="margin-bottom: 8px; line-height: 1.7;">${formattedItem}</li>`;
//                 return;
//             }

//             // 多行项，需要解析主内容和子列表
//             let mainContent = '';
//             let subItems = [];
//             let inSubList = false;
//             let currentSubType = null; // 'number' | 'bullet'

//             for (let i = 0; i < lines.length; i++) {
//                 const line = lines[i];
//                 if (!line) continue;

//                 // 检测编号子列表项
//                 const numMatch = line.match(/^(\d+[).）])\s*(.+)$/);
//                 if (numMatch) {
//                     if (!inSubList) {
//                         inSubList = true;
//                         currentSubType = 'number';
//                     }
//                     subItems.push({ type: 'number', content: numMatch[2].trim() });
//                     continue;
//                 }

//                 // 检测符号子列表项
//                 const bulletMatch = line.match(/^[-•*]\s*(.+)$/);
//                 if (bulletMatch) {
//                     if (!inSubList) {
//                         inSubList = true;
//                         currentSubType = 'bullet';
//                     }
//                     subItems.push({ type: 'bullet', content: bulletMatch[1].trim() });
//                     continue;
//                 }

//                 // 普通内容
//                 if (!inSubList) {
//                     mainContent += (mainContent ? ' ' : '') + line;
//                 } else {
//                     // 如果在子列表中遇到普通内容，结束子列表
//                     subItems.push({ type: 'text', content: line });
//                 }
//             }

//             // 渲染主内容和子列表
//             let itemHtml = '';
//             if (mainContent) {
//                 const formattedMain = mainContent.replace(/\[(\d+(?:\s*,\s*\d+)*|\d+-\d+)\]/g,
//                     '<span style="color: #3498db; font-weight: 500;">[$1]</span>');
//                 itemHtml += formattedMain;
//             }

//             // 渲染子列表
//             if (subItems.length > 0) {
//                 // 分组连续相同类型的列表项
//                 let groups = [];
//                 let currentGroup = [];
//                 let currentType = null;

//                 for (let sub of subItems) {
//                     if (sub.type === 'text') {
//                         // 文本项直接渲染
//                         if (currentGroup.length > 0) {
//                             groups.push({ type: currentType, items: currentGroup });
//                             currentGroup = [];
//                         }
//                         groups.push({ type: 'text', content: sub.content });
//                         currentType = null;
//                     } else {
//                         if (currentType !== sub.type) {
//                             if (currentGroup.length > 0) {
//                                 groups.push({ type: currentType, items: currentGroup });
//                             }
//                             currentGroup = [sub.content];
//                             currentType = sub.type;
//                         } else {
//                             currentGroup.push(sub.content);
//                         }
//                     }
//                 }
//                 if (currentGroup.length > 0) {
//                     groups.push({ type: currentType, items: currentGroup });
//                 }

//                 // 渲染分组
//                 for (let group of groups) {
//                     if (group.type === 'text') {
//                         itemHtml += `<p style="margin: 8px 0; text-indent: 2em;">${escapeHtml(group.content)}</p>`;
//                     } else {
//                         const subTag = group.type === 'number' ? 'ol' : 'ul';
//                         const subStyle = group.type === 'number'
//                             ? 'list-style-type: decimal;'
//                             : 'list-style-type: circle;';
//                         itemHtml += `<${subTag} style="margin: 10px 0 10px 25px; padding-left: 15px; ${subStyle}">`;
//                         for (let subContent of group.items) {
//                             const formattedSub = subContent.replace(/\[(\d+(?:\s*,\s*\d+)*|\d+-\d+)\]/g,
//                                 '<span style="color: #3498db; font-weight: 500;">[$1]</span>');
//                             itemHtml += `<li style="margin-bottom: 6px; line-height: 1.7;">${formattedSub}</li>`;
//                         }
//                         itemHtml += `</${subTag}>`;
//                     }
//                 }
//             }

//             if (itemHtml) {
//                 html += `<li style="margin-bottom: 12px; line-height: 1.8;">${itemHtml}</li>`;
//             }
//         });

//         html += '</ul>';
//         return html;
//     };

//     // 格式化段落（智能识别结构化内容）
//     const formatParagraphs = (text) => {
//         if (!text) return '';

//         // 解析 markdown 风格的内容，提取结构
//         const parseStructuredContent = (content) => {
//             const lines = content.split('\n').map(l => l.trim());
//             let html = '';
//             let currentList = [];
//             let inList = false;
//             let listType = null; // 'number' | 'bullet'

//             const flushList = () => {
//                 if (currentList.length === 0) return;
//                 const tag = listType === 'number' ? 'ol' : 'ul';
//                 const listStyle = listType === 'number'
//                     ? 'list-style-type: decimal;'
//                     : 'list-style-type: disc;';
//                 html += `<${tag} style="margin: 10px 0 10px 20px; padding-left: 20px; ${listStyle}">`;
//                 currentList.forEach(item => {
//                     // 处理列表项内的引用标记 [数字]
//                     const formattedItem = item.replace(/\[(\d+(?:\s*,\s*\d+)*|\d+-\d+)\]/g, '<span style="color: #3498db; font-weight: 500;">[$1]</span>');
//                     html += `<li style="margin-bottom: 8px; line-height: 1.7;">${formattedItem}</li>`;
//                 });
//                 html += `</${tag}>`;
//                 currentList = [];
//                 inList = false;
//                 listType = null;
//             };

//             for (let i = 0; i < lines.length; i++) {
//                 let line = lines[i];

//                 // 空行作为段落分隔，但不跳过（保留换行）
//                 if (!line) {
//                     flushList();
//                     html += '<br>'; // 添加换行
//                     continue;
//                 }

//                 // 检测加粗标题 **xxx:** 或 **xxx**（更宽松的匹配）
//                 const headerMatch = line.match(/^\*\*([^*]+?)[:：]?\*\*[:：]?\s*(.*)$/) ||
//                                     line.match(/^\*\*([^*]+?)[:：]\s*(.*)$/) ||
//                                     line.match(/^【(.+?)】[:：]?\s*(.*)$/);
//                 if (headerMatch) {
//                     flushList();
//                     const title = headerMatch[1].trim();
//                     // 第二个匹配组可能是内容，也可能是空的
//                     const content = headerMatch[2] ? headerMatch[2].trim() : '';
//                     // 标题必须非空且长度合理
//                     if (title && title.length > 0 && title.length < 100) {
//                         html += `<h3 style="margin: 25px 0 15px 0; color: #2c3e50; font-size: 1.15em; font-weight: 600; border-bottom: 2px solid #3498db; padding-bottom: 8px;">${escapeHtml(title)}</h3>`;
//                         if (content) {
//                             html += `<p style="margin: 12px 0; text-indent: 2em; line-height: 1.8;">${escapeHtml(content)}</p>`;
//                         }
//                     } else {
//                         // 如果不符合标题格式，作为普通文本处理
//                         flushList();
//                         html += parseInlineContent(line);
//                     }
//                     continue;
//                 }

//                 // 检测子标题（如"存在性:"、"迫切性:"、"优势:"等）
//                 // 更宽松的匹配，确保能捕获各种标题格式
//                 const subHeaderMatch = line.match(/^([\u4e00-\u9fa5]{2,12}(?:性|点|势|论|述|结|总))[:：]\s*(.*)$/) ||
//                                        line.match(/^([A-Za-z\u4e00-\u9fa5\s]{2,20})[:：]\s*(.*)$/);
//                 if (subHeaderMatch && !line.match(/^\d+[).）]/)) {
//                     // 确保这不是列表项（如 "1) 内容"）
//                     flushList();
//                     const title = subHeaderMatch[1].trim();
//                     const content = subHeaderMatch[2] ? subHeaderMatch[2].trim() : '';

//                     // 验证标题合理性（不太短也不太长，不包含过多标点）
//                     if (title.length >= 2 && title.length <= 30 && !title.match(/[。！？]/)) {
//                         html += `<h4 style="margin: 18px 0 12px 0; color: #34495e; font-size: 1.05em; font-weight: 600; background: #f8f9fa; padding: 8px 12px; border-left: 4px solid #95a5a6;">${escapeHtml(title)}${content ? '：' : ''}</h4>`;
//                         if (content) {
//                             // 检查内容是否是列表开始
//                             if (content.match(/^(\d+[).）]|[-•*])\s/)) {
//                                 // 临时将内容作为一行，递归处理
//                                 const tempLines = [content];
//                                 let j = i + 1;
//                                 while (j < lines.length && lines[j].match(/^(\d+[).）]|[-•*])\s/)) {
//                                     tempLines.push(lines[j]);
//                                     j++;
//                                 }
//                                 // 处理这些列表行
//                                 const listHtml = processListLines(tempLines);
//                                 html += listHtml;
//                                 i = j - 1; // 跳过已处理的行
//                             } else {
//                                 html += `<p style="margin: 10px 0; text-indent: 2em; line-height: 1.8;">${escapeHtml(content)}</p>`;
//                             }
//                         }
//                         continue;
//                     }
//                 }

//                 // 检测编号列表项 (1) xxx 或 1) xxx 或 1. xxx
//                 const numberListMatch = line.match(/^(\d+[).）])\s*(.+)$/);
//                 if (numberListMatch) {
//                     if (inList && listType !== 'number') {
//                         flushList();
//                     }
//                     inList = true;
//                     listType = 'number';
//                     currentList.push(numberListMatch[2].trim());
//                     continue;
//                 }

//                 // 检测符号列表项 (- xxx 或 * xxx)
//                 const bulletListMatch = line.match(/^[-•*]\s*(.+)$/);
//                 if (bulletListMatch) {
//                     if (inList && listType !== 'bullet') {
//                         flushList();
//                     }
//                     inList = true;
//                     listType = 'bullet';
//                     currentList.push(bulletListMatch[1].trim());
//                     continue;
//                 }

//                 // 普通段落
//                 flushList();
//                 html += parseInlineContent(line);
//             }

//             flushList();
//             return html;
//         };

//         // 辅助函数：处理列表行
//         const processListLines = (listLines) => {
//             let html = '';
//             let currentList = [];
//             let listType = null;

//             for (let line of listLines) {
//                 const numMatch = line.match(/^(\d+[).）])\s*(.+)$/);
//                 if (numMatch) {
//                     if (listType && listType !== 'number' && currentList.length > 0) {
//                         // 切换列表类型
//                         html += renderListFromArray(currentList, listType === 'number');
//                         currentList = [];
//                     }
//                     listType = 'number';
//                     currentList.push(numMatch[2].trim());
//                     continue;
//                 }

//                 const bulletMatch = line.match(/^[-•*]\s*(.+)$/);
//                 if (bulletMatch) {
//                     if (listType && listType !== 'bullet' && currentList.length > 0) {
//                         html += renderListFromArray(currentList, listType === 'number');
//                         currentList = [];
//                     }
//                     listType = 'bullet';
//                     currentList.push(bulletMatch[1].trim());
//                     continue;
//                 }
//             }

//             if (currentList.length > 0) {
//                 html += renderListFromArray(currentList, listType === 'number');
//             }

//             return html;
//         };

//         // 辅助函数：从数组渲染列表
//         const renderListFromArray = (arr, isNumbered) => {
//             const tag = isNumbered ? 'ol' : 'ul';
//             let html = `<${tag} style="margin: 10px 0 10px 20px; padding-left: 20px; ${isNumbered ? 'list-style-type: decimal;' : 'list-style-type: disc;'}">`;
//             arr.forEach(item => {
//                 const formattedItem = item.replace(/\[(\d+(?:\s*,\s*\d+)*|\d+-\d+)\]/g, '<span style="color: #3498db; font-weight: 500;">[$1]</span>');
//                 html += `<li style="margin-bottom: 8px; line-height: 1.7;">${formattedItem}</li>`;
//             });
//             html += `</${tag}>`;
//             return html;
//         };

//         // 处理行内内容（引用标记、括号注释等）
//         const parseInlineContent = (line) => {
//             // 处理引用标记 [数字] 或 [数字, 数字] 或 [数字-数字]
//             let formatted = escapeHtml(line);
//             formatted = formatted.replace(/\[(\d+(?:\s*,\s*\d+)*|\d+-\d+)\]/g, '<span style="color: #3498db; font-weight: 500; background: #ebf5fb; padding: 1px 4px; border-radius: 3px;">[$1]</span>');

//             // 处理括号内的引用说明（如"(见VI. DISCUSSION)"）
//             formatted = formatted.replace(/(\([见参详]\s*[^)]+\))/g, '<span style="color: #7f8c8d; font-style: italic;">$1</span>');

//             return `<p style="margin: 12px 0; text-indent: 2em; line-height: 1.9; text-align: justify;">${formatted}</p>`;
//         };

//         // 主处理流程
//         return parseStructuredContent(text);
//     };

//     // 渲染单个字段
//     const renderField = (key, value, isNested = false) => {
//         const label = FIELD_LABELS[key] || key.replace(/_/g, ' ');
//         const type = detectContentType(value);

//         // 处理嵌套对象（如 "问题存在性与迫切性": {"存在性": [], "迫切性": []}）
//         if (type === 'object' && !isNested) {
//             // 检查是否是特定的嵌套结构
//             const hasNestedStructure = value['存在性'] !== undefined || value['迫切性'] !== undefined ||
//                                        value['潜在弱点'] !== undefined || value['局限性'] !== undefined;

//             if (hasNestedStructure) {
//                 let html = `
//                     <div style="margin: 20px 0; padding: 15px 20px; background: #f8f9fa; border-radius: 8px; border: 1px solid #e9ecef;">
//                         <div style="font-weight: 600; color: #2c3e50; margin-bottom: 15px; font-size: 1.05em; border-bottom: 1px solid #dee2e6; padding-bottom: 8px;">
//                             ${escapeHtml(label)}
//                         </div>
//                         <div style="padding-left: 10px;">
//                 `;
//                 // 递归渲染子字段
//                 for (let [subKey, subValue] of Object.entries(value)) {
//                     html += renderField(subKey, subValue, true);
//                 }
//                 html += `</div></div>`;
//                 return html;
//             }
//         }

//         // 根据内容类型决定布局
//         let contentHtml = renderValue(value);
//         if (!contentHtml) return '';

//         // 长内容使用块级布局
//         if (type === 'long_text' || type === 'object_list' || type === 'simple_list') {
//             return `
//                 <div style="margin: 15px 0; padding: 12px 15px; background: #fafbfc; border-left: 3px solid #3498db; border-radius: 0 6px 6px 0;">
//                     <div style="font-weight: 600; color: #2c3e50; margin-bottom: 10px; font-size: 0.95em;">${escapeHtml(label)}</div>
//                     <div style="color: #444;">${contentHtml}</div>
//                 </div>
//             `;
//         }

//         // 嵌套字段的缩进样式
//         if (isNested) {
//             return `
//                 <div style="margin: 12px 0; padding: 8px 12px;">
//                     <span style="font-weight: 600; color: #666; margin-right: 10px; font-size: 0.95em;">${escapeHtml(label)}:</span>
//                     <span style="color: #333;">${contentHtml}</span>
//                 </div>
//             `;
//         }

//         // 短内容使用行内布局
//         return `
//             <div style="margin: 10px 0; padding: 8px 12px;">
//                 <span style="font-weight: 600; color: #555; margin-right: 10px;">${escapeHtml(label)}:</span>
//                 <span style="color: #333;">${contentHtml}</span>
//             </div>
//         `;
//     };

//     // 定义章节顺序和配置 - 匹配 response_format.json 结构
//     const sections = [
//         { key: "extraction", title: "基本信息", icon: "📋", color: "#3498db" },
//         { key: "domain_analysis", title: "学术谱系分析", icon: "🎯", color: "#9b59b6" },
//         { key: "motivation_analysis", title: "研究动机", icon: "💡", color: "#e67e22" },
//         { key: "method_analysis", title: "研究方法", icon: "🔬", color: "#27ae60" },
//         { key: "innovation_evaluation", title: "创新点评估", icon: "⭐", color: "#f1c40f" },
//         { key: "critical_evaluation", title: "批判性审查", icon: "🔍", color: "#e74c3c" }
//     ];

//     // 生成 HTML
//     let html = `
//     <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.7; color: #333; max-width: 850px; margin: 0 auto; padding: 20px;">

//         <!-- 报告头部 -->
//         <div style="text-align: center; padding: 25px 20px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 12px; margin-bottom: 30px; color: black;">
//             <h1 style="margin: 0 0 15px 0; font-size: 1.8em; font-weight: 600;">📄 论文 AI 分析报告</h1>
//             <p style="margin: 0; opacity: 0.95; font-size: 0.95em; line-height: 1.5;">
//                 <b>${escapeHtml(pdfName)}</b><br>
//                 <span style="font-size: 0.85em;">${new Date().toLocaleString('zh-CN')}</span>
//             </p>
//         </div>
//     `;

//     // 渲染各章节
//     sections.forEach(sec => {
//         const data = analysis[sec.key];
//         if (!data || Object.keys(data).length === 0) return;

//         html += `
//         <div style="margin-bottom: 35px;">
//             <h2 style="margin: 0 0 15px 0; padding: 12px 18px; background: ${sec.color}15; border-left: 5px solid ${sec.color}; border-radius: 0 8px 8px 0; font-size: 1.25em; color: ${sec.color}; font-weight: 600;">
//                 ${sec.icon} ${sec.title}
//             </h2>
//             <div style="padding: 5px 10px;">
//         `;

//         // 按优先级排序字段 - 匹配 response_format.json
//         const priorityFields = [
//             // 基本信息
//             '标题', '作者', '发表年份', '期刊', '学科分类',
//             // 学术谱系
//             '核心理论基础', '所属流派或研究范式',
//             // 研究动机
//             '研究动机', '科学痛点', '问题存在性与迫切性',
//             // 研究方法
//             '核心方法', '实验环境',
//             // 创新评估
//             '作者声明的创新点', '创新性评估',
//             // 批判性审查
//             '潜在弱点', '局限性'
//         ];
//         const sortedEntries = Object.entries(data).sort(([a], [b]) => {
//             const aIdx = priorityFields.indexOf(a);
//             const bIdx = priorityFields.indexOf(b);
//             if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
//             if (aIdx !== -1) return -1;
//             if (bIdx !== -1) return 1;
//             return 0;
//         });

//         for (let [key, value] of sortedEntries) {
//             html += renderField(key, value);
//         }

//         html += `</div></div>`;
//     });

//     // 执行摘要（如果有）
//     // if (analysis.final_report) {
//     //     html += `
//     //     <div style="margin: 35px 0; padding: 25px; background: linear-gradient(135deg, #fff9e6 0%, #fff3cd 100%); border-radius: 12px; border: 1px solid #f0e0b0;">
//     //         <h2 style="margin: 0 0 15px 0; color: #856404; font-size: 1.2em;">📝 执行摘要</h2>
//     //         <div style="color: #5d4e37; line-height: 1.9;">
//     //             ${formatParagraphs(analysis.final_report)}
//     //         </div>
//     //     </div>
//     //     `;
//     // }

//     // 错误信息（如果有）
//     if (analysis.errors && analysis.errors.length > 0) {
//         html += `
//         <div style="margin: 25px 0; padding: 20px; background: #f8d7da; border-radius: 8px; border-left: 5px solid #dc3545;">
//             <h3 style="margin: 0 0 10px 0; color: #721c24;">⚠️ 分析过程中的问题</h3>
//             ${analysis.errors.map(e => `<p style="margin: 5px 0; color: #721c24;">• ${escapeHtml(e)}</p>`).join('')}
//         </div>
//         `;
//     }

//     // 页脚
//     html += `
//         <div style="text-align: center; margin-top: 40px; padding: 20px; border-top: 1px solid #eee;">
//             <p style="color: #999; font-size: 0.85em; margin: 0;">
//                 由 <b>LangGraph Paper Agent Loop V3</b> 自动生成<br>
//                 <span style="font-size: 0.8em;">基于 4 层 Agent 架构 · Context Cache 优化 · Langfuse 提示词管理</span>
//             </p>
//         </div>
//     </div>
//     `;

//     return html;
// }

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