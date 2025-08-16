// 全局状态（添加PNG过滤统计）
let state = {
    isCrawling: false,
    visitedImages: new Set(),
    detectInterval: null,
    foundCount: 0,
    pngFilteredCount: 0, // 新增：被过滤的PNG图片数量
    queueFull: false,
    queueStatus: null
};

// 图片选择器（使用原始选择器，不做修改）
const IMAGE_SELECTORS = [
    'img[data-retry-count][src]',
    'img[data-cui-image][src]',
    'img[data-state][src]',
    'img[data-js-main-img][src]',
    'img[data-did-mount][src]'

];

// 创建固定面板（保持原始结构）
function createFixedPanel() {
    const panel = document.createElement('div');
    panel.id = 'temu-downloader-panel';
    panel.className = 'fixed-panel';
    panel.innerHTML = `
        <h3 class="drag-handle">Temu图片下载器</h3>
        <button id="toggleBtn" class="start-btn">开始爬取</button>
        
        <div class="status">
            <div>状态：<span id="status">未启动</span></div>
            <div>已发现：<span id="foundCount">0</span></div>
            <div>已过滤商标图：<span id="pngFilteredCount">0</span></div>
            <div>已下载：<span id="downloadedCount">0</span></div>
            <div>下载失败：<span id="failedCount">0</span></div>
            <div>队列状态：<span id="queueStatus">-</span></div>
            <div>文件夹：<span id="folderName">-</span></div>
        </div>
        <button id="resetBtn" class="reset-btn">重置统计</button>
    `;
    
    document.body.appendChild(panel);
    
    // 绑定按钮事件（原始绑定方式）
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
                // 重置本地统计
                state.foundCount = 0;
                state.pngFilteredCount = 0;
                state.visitedImages.clear();
                
                // 更新显示
                document.getElementById('foundCount').textContent = '0';
                document.getElementById('pngFilteredCount').textContent = '0';
            }
        });
    });
    
    // 初始化拖拽功能（保持原始实现）
    initDraggable(panel);
}

// 初始化拖拽功能（完全保留原始代码）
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

// 保存/恢复面板位置（保持原始）
function savePanelPosition(element) {
    try {
        const position = {
            left: element.style.left,
            top: element.style.top
        };
        localStorage.setItem('temuDownloaderPosition', JSON.stringify(position));
    } catch (e) {
        console.error('保存面板位置失败:', e);
    }
}

function restorePanelPosition(element) {
    try {
        const position = JSON.parse(localStorage.getItem('temuDownloaderPosition'));
        if (position && position.left && position.top) {
            element.style.left = position.left;
            element.style.top = position.top;
        }
    } catch (e) {
        console.error('恢复面板位置失败:', e);
    }
}

// 消息监听（原始逻辑不变）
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

// 开始/停止爬取（保持原始实现）
function startCrawl() {
    state.isCrawling = true;
    state.detectInterval = setInterval(detectImages, 200); // 提高检测频率
    console.log('爬取已启动');
    updatePanelStatus();
}

function stopCrawl() {
    state.isCrawling = false;
    clearInterval(state.detectInterval);
    console.log('爬取已停止');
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

// 检测图片（添加PNG过滤统计）
function detectImages() {
    if (!state.isCrawling) return;
    
    let newImages = [];
    let pngCount = 0; // 统计PNG图片数量
    
    IMAGE_SELECTORS.forEach(selector => {
        const elements = document.querySelectorAll(selector);
        elements.forEach(img => {
            const src = img.getAttribute('src')?.split('?')[0];
            if (src && !state.visitedImages.has(src)) {
                state.visitedImages.add(src);
                state.foundCount++;
                
                // 检查是否为PNG格式
                const ext = src.split('.').pop().toLowerCase();
                if (ext === 'png') {
                    pngCount++;
                    state.pngFilteredCount++;
                } else {
                    newImages.push({ src, element: img });
                }
            }
        });
    });
    
    // 更新PNG过滤统计显示
    if (pngCount > 0) {
        document.getElementById('pngFilteredCount').textContent = state.pngFilteredCount;
        console.log(`检测到 ${pngCount} 张PNG图片，已过滤`);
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

// 发送图片到后台下载（过滤PNG格式）
function sendImagesToDownload(images) {
    const folder = getFolderName();
    
    // 过滤掉PNG格式的图片
    const imageTasks = images
        .map(img => {
            const ext = getFileExtension(img.src);
            return {
                url: img.src,
                id: extractImageId(img.element),
                ext: ext,
                folder: folder
            };
        })
        .filter(task => task.ext !== null); // 过滤掉ext为null的PNG图片
    
    // 如果没有有效的图片，直接返回
    if (imageTasks.length === 0) {
        console.log('所有图片都是PNG格式，已跳过下载');
        return;
    }
    
    console.log(`准备下载 ${imageTasks.length} 张图片（已过滤PNG格式）`);
    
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

// 获取文件夹名（简化版本，直接解析URL）
function getFolderName() {
    const url = location.href;

    
    // 直接解析URL中的search_key参数
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const searchKey = urlParams.get('search_key');
        
        if (searchKey) {
            // URL解码
            const decodedSearchKey = decodeURIComponent(searchKey);
            
            const folderName = `Temu_Images/search_${sanitizeFolderName(decodedSearchKey)}`;

            return folderName;
        }
    } catch (e) {
        console.error('URL解析失败:', e);
    }
    
    // 如果没有search_key参数，尝试其他方式
    
    // 尝试提取店铺名
    const shopNameEle = document.querySelector('.shop-name');
    if (shopNameEle) {
        const shopName = shopNameEle.textContent.trim();
        if (shopName) {
            const folderName = `Temu_Images/shop_${sanitizeFolderName(shopName)}`;

            return folderName;
        }
    }
    
    // 尝试提取页面标题
    const titleEle = document.querySelector('[role="button"] h1');
    if (titleEle) {
        const title = titleEle.textContent.trim();
        if (title) {
            const folderName = `Temu_Images/page_${sanitizeFolderName(title)}`;

            return folderName;
        }
    }
    
    // 默认文件夹

    return `Temu_Images/other`;
}

// 清理文件夹名（简化版本）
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

// 提取图片ID（原始逻辑不变）
function extractImageId(imgElement) {
    let parent = imgElement.parentElement;
    const ID_PATTERN = /(goodContainer|goodsImage)-(\d+)/;
    
    for (let i = 0; i < 5; i++) {
        if (!parent) break;
        const tooltip = parent.getAttribute('data-tooltip');
        if (tooltip && ID_PATTERN.test(tooltip)) {
            return ID_PATTERN.exec(tooltip)[2];
        }
        parent = parent.parentElement;
    }
    
    return String(hashString(imgElement.src)).slice(0, 10);
}

// 字符串哈希（保持原始）
function hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return Math.abs(hash);
}

// 获取文件扩展名（禁止PNG格式）
function getFileExtension(url) {
    const ext = url.split('.').pop().toLowerCase();
    const validExts = ['jpg', 'jpeg', 'gif', 'webp'];
    
    // 如果是PNG格式，返回null表示不下载
    if (ext === 'png') {
        return null;
    }
    
    return validExts.includes(ext) ? `.${ext}` : '.jpg';
}

// 页面加载后创建面板（保持原始）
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
    window.testTemuSearchKey = function() {

        const url = location.href;

        
        try {
            const urlParams = new URLSearchParams(window.location.search);
            const searchKey = urlParams.get('search_key');

            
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
    

});
    