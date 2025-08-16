// 全局状态（与Temu结构一致）
let state = {
    isCrawling: false,
    visitedImages: new Set(),
    detectInterval: null,
    foundCount: 0,
    queueFull: false,
    queueStatus: null
};

// Pinterest图片选择器（基于Python代码逻辑优化）
const IMAGE_SELECTORS = [
    // 1. 常规pin图片 - 对应Python中的常规pin图片检测
    'div[data-test-id="pin"][data-test-pin-id] div[data-test-id="non-story-pin-image"] img',
    // 2. 特写图片 - 对应Python中的特写图片检测
    'img.hCL.kVc.L4E.MIw'
];

// 创建固定面板（保持Temu原始结构）
function createFixedPanel() {
    const panel = document.createElement('div');
    panel.id = 'pinterest-downloader-panel';
    panel.className = 'fixed-panel';
    panel.innerHTML = `
        <h3 class="drag-handle">Pinterest图片下载器</h3>
        <button id="toggleBtn" class="start-btn">开始爬取</button>
        
        <div class="status">
            <div>状态：<span id="status">未启动</span></div>
            <div>已发现：<span id="foundCount">0</span></div>
            <div>已下载：<span id="downloadedCount">0</span></div>
            <div>下载失败：<span id="failedCount">0</span></div>
            <div>队列状态：<span id="queueStatus">-</span></div>
            <div>文件夹：<span id="folderName">-</span></div>
        </div>
        <button id="resetBtn" class="reset-btn">重置统计</button>
    `;
    
    document.body.appendChild(panel);
    
    // 绑定按钮事件（保持Temu原始绑定方式）
    document.getElementById('toggleBtn').addEventListener('click', () => {
        if (state.isCrawling) {
            stopCrawl();
        } else {
            startCrawl();
        }
    });
    
    // 绑定重置按钮事件
    document.getElementById('resetBtn').addEventListener('click', () => {
        chrome.runtime.sendMessage({ action: 'resetStats' }, (response) => {
            if (response && response.success) {

            }
        });
    });
    
    // 初始化拖拽功能（完全复用Temu实现）
    initDraggable(panel);
}

// 初始化拖拽功能（与Temu代码完全一致）
function initDraggable(element) {
    const handle = element.querySelector('.drag-handle');
    let isDragging = false;
    let offsetX, offsetY;
    
    handle.style.cursor = 'move';
    
    handle.addEventListener('mousedown', (e) => {
        isDragging = true;
        offsetX = e.clientX - element.getBoundingClientRect().left;
        offsetY = e.clientY - element.getBoundingClientRect().top;
        element.classList.add('dragging');
        e.preventDefault();
    });
    
    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        
        const x = e.clientX - offsetX;
        const y = e.clientY - offsetY;
        
        const maxX = window.innerWidth - element.offsetWidth;
        const maxY = window.innerHeight - element.offsetHeight;
        
        const boundedX = Math.max(0, Math.min(x, maxX));
        const boundedY = Math.max(0, Math.min(y, maxY));
        
        element.style.left = `${boundedX}px`;
        element.style.top = `${boundedY}px`;
    });
    
    document.addEventListener('mouseup', () => {
        if (isDragging) {
            isDragging = false;
            element.classList.remove('dragging');
            savePanelPosition(element);
        }
    });
    
    restorePanelPosition(element);
}

// 保存/恢复面板位置（与Temu代码完全一致）
function savePanelPosition(element) {
    try {
        const position = {
            left: element.style.left,
            top: element.style.top
        };
        localStorage.setItem('pinterestDownloaderPosition', JSON.stringify(position));
    } catch (e) {
        console.error('保存面板位置失败:', e);
    }
}

function restorePanelPosition(element) {
    try {
        const position = JSON.parse(localStorage.getItem('pinterestDownloaderPosition'));
        if (position && position.left && position.top) {
            element.style.left = position.left;
            element.style.top = position.top;
        }
    } catch (e) {
        console.error('恢复面板位置失败:', e);
    }
}

// 消息监听（与Temu逻辑一致）
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

    
    switch (message.action) {
        case 'updateDownloadStats':
            const downloadedEl = document.getElementById('downloadedCount');
            const failedEl = document.getElementById('failedCount');
            if (downloadedEl && failedEl) {
                downloadedEl.textContent = message.stats.downloadedCount || 0;
                failedEl.textContent = message.stats.failedCount || 0;

            } else {
                console.warn('统计元素未找到');
            }
            return true;
            
        case 'getStatus':
            sendResponse({ state });
            return true;
    }
    return false;
});

// 开始/停止爬取（保持Temu原始实现）
function startCrawl() {
    state.isCrawling = true;
    state.detectInterval = setInterval(detectImages, 200); // 提高检测频率

    updatePanelStatus();
}

function stopCrawl() {
    state.isCrawling = false;
    clearInterval(state.detectInterval);

    updatePanelStatus();
}

function updatePanelStatus() {
    const btn = document.getElementById('toggleBtn');
    const status = document.getElementById('status');
    
    if (state.isCrawling) {
        btn.textContent = '停止爬取';
        btn.className = 'stop-btn';
        status.textContent = '爬取中';
    } else {
        btn.textContent = '开始爬取';
        btn.className = 'start-btn';
        status.textContent = '未启动';
    }
    
    document.getElementById('foundCount').textContent = state.foundCount;
    
    // 更新文件夹名显示
    const folderName = getFolderName();
    document.getElementById('folderName').textContent = folderName;
    
    // 更新队列状态
    updateQueueStatus();
}

// 转换Pinterest图片URL为原图链接
function convertToOriginalUrl(src) {
    if (!src || !src.includes('pinimg.com')) return src;
    
    // 移除URL参数
    let cleanUrl = src.split('?')[0];
    
    // 替换所有可能的像素尺寸为originals
    const pixelPatterns = [
        /236x/g,
        /474x/g,
        /736x/g,
        /100x/g,
        /200x/g,
        /300x/g,
        /400x/g,
        /500x/g,
        /600x/g,
        /800x/g,
        /1000x/g,
        /1200x/g,
        /1400x/g,
        /1600x/g,
        /1800x/g,
        /2000x/g
    ];
    
    let originalUrl = cleanUrl;
    pixelPatterns.forEach(pattern => {
        if (pattern.test(originalUrl)) {
            originalUrl = originalUrl.replace(pattern, 'originals');

        }
    });
    
    return originalUrl;
}

// 严格检查是否为有效图片（保留用于其他场景）
function isValidImage(src) {
    if (!src || !src.startsWith('http')) return false;
    
    // 检查文件扩展名，排除xml
    const url = src.toLowerCase();
    const invalidExtensions = ['.xml', '.svg'];
    
    for (const ext of invalidExtensions) {
        if (url.includes(ext)) {

            return false;
        }
    }
    
    // 检查是否为Pinterest图片域名
    if (!url.includes('pinimg.com')) {

        return false;
    }
    
    return true;
}

// 检测图片（基于Python代码逻辑优化）
function detectImages() {
    if (!state.isCrawling) return;
    
    let newImages = [];
    
    // 1. 常规pin图片检测（对应Python中的常规pin图片检测）
    try {
        const pinContainers = document.querySelectorAll('div[data-test-id="pin"][data-test-pin-id]');
        
        pinContainers.forEach(container => {
            try {
                const pinId = container.getAttribute('data-test-pin-id');
                if (!pinId) {

                    return;
                }
                
                // 检查是否已下载过
                if (state.visitedImages.has(pinId)) {

                    return;
                }
                
                // 查找图片元素
                const img = container.querySelector('div[data-test-id="non-story-pin-image"] img');
                if (!img) {

                    return;
                }
                
                let src = img.getAttribute('src');
                if (!src || !src.includes('http')) {

                    return;
                }
                
                // 转换为原图链接
                const originalSrc = convertToOriginalUrl(src);
                
                // 严格检查文件扩展名
                const ext = getFileExtension(originalSrc);
                if (ext === '.xml' || ext === '.svg') {

                    return;
                }
                
                // 添加到下载列表
                state.visitedImages.add(pinId);
                state.foundCount++;
                newImages.push({ 
                    src: originalSrc, 
                    element: img, 
                    pinId: pinId,
                    type: 'pin'
                });
                
                
            } catch (e) {
                console.error('处理pin容器时出错:', e);
            }
        });
    } catch (e) {
        console.error('常规pin图片检测出错:', e);
    }
    
    // 2. 特写图片检测（对应Python中的特写图片检测）
    try {
        const featureImages = document.querySelectorAll('img.hCL.kVc.L4E.MIw');
        
        featureImages.forEach(img => {
            try {
                let src = img.getAttribute('src');
                if (!src || !src.includes('http')) {

                    return;
                }
                
                // 标准化URL（对应Python的normalize_image_url）
                const normalizedSrc = src.split('?')[0];
                
                // 检查是否已下载过
                if (state.visitedImages.has(normalizedSrc)) {

                    return;
                }
                
                // 转换为原图链接
                const highResSrc = convertToOriginalUrl(src);
                
                // 严格检查文件扩展名
                const ext = getFileExtension(highResSrc);
                if (ext === '.xml' || ext === '.svg') {

                    return;
                }
                
                // 生成哈希ID（对应Python逻辑）
                const imgHash = hashString(highResSrc) & 0xFFFFFFFFFFFFFFFF;
                
                // 添加到下载列表
                state.visitedImages.add(normalizedSrc);
                state.foundCount++;
                newImages.push({ 
                    src: highResSrc, 
                    element: img, 
                    pinId: String(imgHash),
                    type: 'feature'
                });
                
                
            } catch (e) {
                console.error('处理特写图片时出错:', e);
            }
        });
    } catch (e) {
        console.error('特写图片检测出错:', e);
    }
    
    if (newImages.length > 0) {
        // 检查队列状态
        if (state.queueFull) {
            console.log('队列已满，跳过新图片检测');
            return;
        }
        
        sendImagesToDownload(newImages);
        document.getElementById('foundCount').textContent = state.foundCount;
    }
}

// 发送图片到后台下载（基于Python逻辑优化）
function sendImagesToDownload(images) {
    const folder = getFolderName();
    
    const imageTasks = images.map(img => ({
        url: img.src,
        id: img.pinId, // 使用新的pinId
        ext: getFileExtension(img.src),
        folder: folder
    }));
    
    chrome.runtime.sendMessage({
        action: 'downloadImages',
        images: imageTasks
    }, response => {
        if (!response || !response.success) {
            console.error('发送下载请求失败:', response);
            
            // 检查是否是队列已满
            if (response && response.queueFull) {
                state.queueFull = true;
                updateQueueStatus();
                showQueueFullWarning();
            }
        } else {
            // 更新队列状态
            if (response.queueSize) {
                updateQueueStatus(response.queueSize);
            }
        }
    });
}

// 更新队列状态显示
function updateQueueStatus(queueSize = null) {
    chrome.runtime.sendMessage({ action: 'getQueueStatus' }, (response) => {
        if (response && response.success) {
            state.queueStatus = response.queueStatus;
            const status = response.queueStatus;
            
            // 更新队列状态显示
            const queueStatusEl = document.getElementById('queueStatus');
            if (queueStatusEl) {
                queueStatusEl.textContent = `${status.pending}/${status.maxSize} (可用:${status.availableSlots})`;
                
                // 根据队列状态改变颜色
                if (status.availableSlots <= 0) {
                    queueStatusEl.style.color = '#ff4444';
                    state.queueFull = true;
                } else if (status.availableSlots <= 20) {
                    queueStatusEl.style.color = '#ffaa00';
                    state.queueFull = false;
                } else {
                    queueStatusEl.style.color = '#44ff44';
                    state.queueFull = false;
                }
            }
        }
    });
}

// 显示队列已满警告
function showQueueFullWarning() {
    const statusEl = document.getElementById('status');
    if (statusEl) {
        statusEl.textContent = '队列已满，等待中...';
        statusEl.style.color = '#ff4444';
    }
    
    // 5秒后重新检查队列状态
    setTimeout(() => {
        updateQueueStatus();
        const statusEl = document.getElementById('status');
        if (statusEl && !state.queueFull) {
            statusEl.textContent = '爬取中';
            statusEl.style.color = '#44ff44';
        }
    }, 5000);
}

// 获取文件夹名（Pinterest专用逻辑，基于Temu结构）
function getFolderName() {
    const url = location.href;
    
    // 直接解析URL中的q参数
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const searchKey = urlParams.get('q');
        
        if (searchKey) {
            // URL解码
            const decodedSearchKey = decodeURIComponent(searchKey);
            
            const folderName = `Pinterest_Images/search_${sanitizeFolderName(decodedSearchKey)}`;

            return folderName;
        }
    } catch (e) {
        console.error('URL解析失败:', e);
    }
    
    // 如果没有q参数，尝试其他方式
    
    // 尝试提取板块名称
    const boardName = document.querySelector('.tBJ.dyH.iFc.kVc.L4E')?.textContent?.trim();
    if (boardName) {
        const folderName = `Pinterest_Images/board_${sanitizeFolderName(boardName)}`;

        return folderName;
    }
    
    // 尝试提取页面标题
    const titleEle = document.querySelector('h1, .title');
    if (titleEle) {
        const title = titleEle.textContent.trim();
        if (title) {
            const folderName = `Pinterest_Images/page_${sanitizeFolderName(title)}`;

            return folderName;
        }
    }
    
    // 默认文件夹

    return `Pinterest_Images/other`;
}

// 清理文件夹名（与Temu实现一致）
function sanitizeFolderName(name) {
    // 移除或替换非法字符（Windows和Linux通用）
    const sanitized = name
        .replace(/[\\/*?:"<>|]/g, '_') // 替换非法字符为下划线
        .replace(/\s+/g, '_')          // 替换连续空格为下划线
        .trim()                        // 去除首尾空格
        .slice(0, 50);                 // 限制最大长度为50字符
    
    // 如果清理后为空，使用默认名称
    return sanitized || 'unknown';
}

// 提取图片ID（保留用于其他场景）
function extractImageId(imgElement) {
    // 从Pin容器提取ID
    let parent = imgElement.closest('[data-test-id="pin"]');
    if (parent) {
        const pinId = parent.getAttribute('data-test-pin-id');
        if (pinId) return pinId;
    }
    
    // fallback到哈希
    return String(hashString(imgElement.src)).slice(0, 10);
}

// 字符串哈希（与Temu代码完全一致）
function hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return Math.abs(hash);
}

// 获取文件扩展名（严格检查，排除xml）
function getFileExtension(url) {
    const ext = url.split('.').pop().toLowerCase();
    const validExts = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
    const invalidExts = ['xml', 'svg'];
    
    // 检查是否为无效扩展名
    if (invalidExts.includes(ext)) {

        return '.jpg'; // 默认使用jpg
    }
    
    return validExts.includes(ext) ? `.${ext}` : '.jpg';
}

// 页面加载后初始化（与Temu逻辑一致）
window.addEventListener('load', () => {
    createFixedPanel();
    
    // 延迟获取初始下载统计，确保面板已创建
    setTimeout(() => {
        chrome.runtime.sendMessage({ action: 'getDownloadStats' }, (stats) => {
            if (stats) {
                const downloadedEl = document.getElementById('downloadedCount');
                const failedEl = document.getElementById('failedCount');
                if (downloadedEl && failedEl) {
                    downloadedEl.textContent = stats.downloadedCount || 0;
                    failedEl.textContent = stats.failedCount || 0;
                }
            }
        });
        
        // 初始化文件夹名显示
        updatePanelStatus();
        
        // 测试当前页面的文件夹名获取
        setTimeout(() => {

            const folderName = getFolderName();

        }, 500);
    }, 100);
    
    // 添加全局测试函数，可以在控制台调用
    window.testPinterestSearchKey = function() {

        const url = location.href;

        
        try {
            const urlParams = new URLSearchParams(window.location.search);
            const searchKey = urlParams.get('q');
            
            if (searchKey) {
                const decoded = decodeURIComponent(searchKey);

                return decoded;
            } else {

                return null;
            }
        } catch (e) {
            console.error('测试失败:', e);
            return null;
        }
    };
    
    // 添加URL转换测试函数
    window.testPinterestUrlConversion = function() {
        
        const testUrls = [
            'https://i.pinimg.com/236x/abc123/def456.jpg',
            'https://i.pinimg.com/474x/abc123/def456.jpg',
            'https://i.pinimg.com/736x/abc123/def456.jpg',
            'https://i.pinimg.com/100x/abc123/def456.jpg',
            'https://i.pinimg.com/200x/abc123/def456.jpg',
            'https://i.pinimg.com/1000x/abc123/def456.jpg'
        ];
        
        testUrls.forEach(url => {
            const original = convertToOriginalUrl(url);

        });
    };
    

});
    