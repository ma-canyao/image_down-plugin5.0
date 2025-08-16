// 全局状态（与Temu结构一致）
let state = {
    isCrawling: false,
    visitedImages: new Set(),
    detectInterval: null,
    foundCount: 0,
    queueFull: false,
    queueStatus: null
};

// Shein图片选择器（根据平台特性定制）
const IMAGE_SELECTORS = [
    '[role="listitem"] img[src]'
];

// 创建固定面板（保持Temu原始结构）
function createFixedPanel() {
    const panel = document.createElement('div');
    panel.id = 'shein-downloader-panel';
    panel.className = 'fixed-panel';
    panel.innerHTML = `
        <h3 class="drag-handle">Shein图片下载器</h3>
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
                console.log('统计已重置');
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
        localStorage.setItem('sheinDownloaderPosition', JSON.stringify(position));
    } catch (e) {
        console.error('保存面板位置失败:', e);
    }
}

function restorePanelPosition(element) {
    try {
        const position = JSON.parse(localStorage.getItem('sheinDownloaderPosition'));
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
    console.log('Shein爬取已启动');
    updatePanelStatus();
}

function stopCrawl() {
    state.isCrawling = false;
    clearInterval(state.detectInterval);
    console.log('Shein爬取已停止');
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

// 转换Shein图片URL为原图链接
function convertToOriginalUrl(src) {
    if (!src) return src;
    
    // 移除URL参数
    let cleanUrl = src.split('?')[0];
    
    // 替换缩略图尺寸为原图
    const thumbnailPatterns = [
        /_thumbnail_\d+x\d+/g,  // 匹配 _thumbnail_405x552
        /_small_\d+x\d+/g,      // 匹配 _small_200x300
        /_medium_\d+x\d+/g,     // 匹配 _medium_400x600
        /_large_\d+x\d+/g,      // 匹配 _large_800x1200
        /_thumbnail_/g,         // 匹配 _thumbnail_
        /_small_/g,             // 匹配 _small_
        /_medium_/g,            // 匹配 _medium_
        /_large_/g              // 匹配 _large_
    ];
    
    let originalUrl = cleanUrl;
    let hasChanged = false;
    
    thumbnailPatterns.forEach(pattern => {
        if (pattern.test(originalUrl)) {
            originalUrl = originalUrl.replace(pattern, '');
            hasChanged = true;
        }
    });
    
    if (hasChanged) {

    }
    
    return originalUrl;
}

// 严格检查是否为有效图片（只检查后缀名）
function isValidImage(src) {
    if (!src || !src.startsWith('http')) {

        return false;
    }
    
    const url = src.toLowerCase();
    
    // 检查文件扩展名，只允许图片格式
    const validExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    const invalidExtensions = ['.xml', '.svg', '.css', '.js', '.html', '.txt'];
    
    // 检查无效扩展名
    for (const ext of invalidExtensions) {
        if (url.includes(ext)) {

            return false;
        }
    }
    
    // 检查是否为有效图片扩展名
    const hasValidExtension = validExtensions.some(ext => url.includes(ext));
    if (!hasValidExtension) {

        return false;
    }
    

    return true;
}

// 检测图片（分别处理前十张和后续图片）
function detectImages() {
    if (!state.isCrawling) return;
    
    let newImages = [];
    
    // 1. 处理前十张图片
    const firstTenImages = document.querySelectorAll('.fsp-element.crop-image-container__img.not-fsp-element');

    
    firstTenImages.forEach((img, index) => {
        try {
            // 尝试从多个属性获取图片URL
            let src = img.getAttribute('data-before-crop-src') || 
                      img.getAttribute('data-src') || 
                      img.getAttribute('src');
            
            if (!src) {
 
                return;
            }
            
            // 处理相对路径
            if (!src.startsWith('http')) {
                src = new URL(src, window.location.origin).href;
            }
            
            // 严格检查是否为有效图片
            if (!isValidImage(src)) return;
            
            // 转换为原图链接
            const originalSrc = convertToOriginalUrl(src);
            const pureSrc = originalSrc.split('?')[0];
            
            if (pureSrc && !state.visitedImages.has(pureSrc)) {
                state.visitedImages.add(pureSrc);
                state.foundCount++;
                newImages.push({ 
                    src: pureSrc, 
                    element: img,
                    type: 'shein_first_ten',
                    index: index + 1
                });
                

            }
            
        } catch (e) {
            console.error(`处理前十张图片第${index + 1}张时出错:`, e);
        }
    });
    
    // 2. 处理后续图片
    const laterImages = document.querySelectorAll('.lazyload.fsp-element.crop-image-container__img');

    
    laterImages.forEach((img, index) => {
        try {
            // 尝试从多个属性获取图片URL
            let src = img.getAttribute('data-before-crop-src') || 
                      img.getAttribute('data-src') || 
                      img.getAttribute('src');
            
            if (!src) {

                return;
            }
            
            // 处理相对路径
            if (!src.startsWith('http')) {
                src = new URL(src, window.location.origin).href;
            }
            
            // 严格检查是否为有效图片
            if (!isValidImage(src)) return;
            
            // 转换为原图链接
            const originalSrc = convertToOriginalUrl(src);
            const pureSrc = originalSrc.split('?')[0];
            
            if (pureSrc && !state.visitedImages.has(pureSrc)) {
                state.visitedImages.add(pureSrc);
                state.foundCount++;
                newImages.push({ 
                    src: pureSrc, 
                    element: img,
                    type: 'shein_later',
                    index: index + 1
                });
                

            }
            
        } catch (e) {
            console.error(`处理后续图片第${index + 1}张时出错:`, e);
        }
    });
    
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

// 发送图片到后台下载（添加预检查）
function sendImagesToDownload(images) {
    const folder = getFolderName();
    
    // 过滤和验证图片
    const validImages = images.filter(img => {
        // 再次验证图片URL
        if (!isValidImage(img.src)) {
            return false;
        }
        return true;
    });
    
    if (validImages.length === 0) {
        return;
    }
    
    const imageTasks = validImages.map(img => ({
        url: img.src,
        id: extractImageId(img.element),
        ext: getFileExtension(img.src),
        folder: folder
    }));
    
    // 分批发送，提高下载速度
    const batchSize = 10; // 增加批次大小
    for (let i = 0; i < imageTasks.length; i += batchSize) {
        const batch = imageTasks.slice(i, i + batchSize);
        
        setTimeout(() => {
            chrome.runtime.sendMessage({
                action: 'downloadImages',
                images: batch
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
        }, i * 100); // 减少批次间隔到100ms
    }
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

// 解析src_identifier参数提取关键词
function parseSrcIdentifier(srcIdentifier) {
    if (!srcIdentifier) return null;
    
    try {
        // URL解码
        const decoded = decodeURIComponent(srcIdentifier);

        
        // 解析不同的格式
        // 格式1: fc=Men Clothing`sc=Men Clothing`tc=Tops`oc=T-shirts
        // 格式2: st=3`sc=shirts
        // 格式3: on=store`cn=MODENGYING
        
        const parts = decoded.split('`');
        const keywords = [];
        
        parts.forEach(part => {
            const [key, value] = part.split('=');
            if (value && value.trim()) {
                keywords.push(value.trim());
            }
        });
        
        // 去重并组合关键词
        const uniqueKeywords = [...new Set(keywords)];
        const result = uniqueKeywords.join('_');
        

        return result;
        
    } catch (e) {
        console.error('解析src_identifier失败:', e);
        return null;
    }
}

// 获取文件夹名（Shein专用逻辑，基于Temu结构）
function getFolderName() {
    const url = location.href;

    
    // 优先解析src_identifier参数
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const srcIdentifier = urlParams.get('src_identifier');
        
        if (srcIdentifier) {
            const keyword = parseSrcIdentifier(srcIdentifier);
            if (keyword) {
                const folderName = `Shein_Images/${sanitizeFolderName(keyword)}`;

                return folderName;
            }
        }
    } catch (e) {
        console.error('解析src_identifier失败:', e);
    }
    
    // 如果没有src_identifier，尝试其他搜索参数
    try {
        const urlParams = new URLSearchParams(window.location.search);
        
        // 尝试多种搜索参数
        const searchKey = urlParams.get('search_key') || 
                         urlParams.get('q') || 
                         urlParams.get('keyword');
        
        if (searchKey) {
            // URL解码
            const decodedSearchKey = decodeURIComponent(searchKey);

            
            const folderName = `Shein_Images/search_${sanitizeFolderName(decodedSearchKey)}`;

            return folderName;
        }
    } catch (e) {
        console.error('URL解析失败:', e);
    }
    
    // 如果没有搜索参数，尝试其他方式

    
    // 尝试提取商品名称
    const productName = document.querySelector('.product-intro__head-name, .product-intro__head-title')?.textContent?.trim();
    if (productName) {
        const folderName = `Shein_Images/product_${sanitizeFolderName(productName)}`;

        return folderName;
    }
    
    // 尝试提取店铺名称
    const shopName = document.querySelector('.shop-banner-common__item-header-title, .shop-name')?.textContent?.trim();
    if (shopName) {
        const folderName = `Shein_Images/shop_${sanitizeFolderName(shopName)}`;

        return folderName;
    }
    
    // 尝试提取页面标题
    const titleEle = document.querySelector('h1, .page-title');
    if (titleEle) {
        const title = titleEle.textContent.trim();
        if (title) {
            const folderName = `Shein_Images/page_${sanitizeFolderName(title)}`;

            return folderName;
        }
    }
    
    // 默认文件夹

    return `Shein_Images/other`;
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

// 提取图片ID（适配Shein结构）
function extractImageId(imgElement) {
    // 1. 从data-before-crop-src提取原始文件名
    const beforeCropSrc = imgElement.getAttribute('data-before-crop-src');
    if (beforeCropSrc) {
        const fileNameMatch = beforeCropSrc.match(/([0-9a-f]+)_thumbnail/);
        if (fileNameMatch && fileNameMatch[1]) {
            return fileNameMatch[1];
        }
    }
    
    // 2. 从URL提取
    const urlMatch = imgElement.src.match(/([0-9a-f]+)_thumbnail/);
    if (urlMatch && urlMatch[1]) {
        return urlMatch[1];
    }
    
    // 3. 从容器属性提取
    const container = imgElement.closest('.crop-image-container');
    if (container) {
        const containerSrc = container.getAttribute('data-before-crop-src');
        if (containerSrc) {
            const containerMatch = containerSrc.match(/([0-9a-f]+)_thumbnail/);
            if (containerMatch && containerMatch[1]) {
                return containerMatch[1];
            }
        }
    }
    
    // 4. fallback到哈希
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
    window.testSheinSearchKey = function() {

        const url = location.href;

        
        try {
            const urlParams = new URLSearchParams(window.location.search);
            
            // 优先测试src_identifier
            const srcIdentifier = urlParams.get('src_identifier');
            if (srcIdentifier) {

                const keyword = parseSrcIdentifier(srcIdentifier);
                if (keyword) {

                    return keyword;
                }
            }
            
            // 测试其他搜索参数
            const searchKey = urlParams.get('search_key') || urlParams.get('q') || urlParams.get('keyword');

            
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
    window.testSheinUrlConversion = function() {

        
        const testUrls = [
            'https://img.ltwebstatic.com/images3_pi/2024/04/16/1713236_thumbnail_405x552.jpg',
            'https://img.ltwebstatic.com/images3_spmp/2025/07/17/1717578_thumbnail_405x552.jpg',
            'https://img.ltwebstatic.com/v4/j/spmp/2025/05/11/1752740_thumbnail_405x552.jpg',
            'https://img.ltwebstatic.com/v4/j/pi/2024/12/20/1746948_thumbnail_405x552.jpg',
            'https://img.shein.com/abc123_thumbnail_100x100.jpg',
            'https://img.shein.com/def456_small_200x200.jpg',
            'https://img.shein.com/ghi789_medium_300x300.jpg',
            'https://img.shein.com/jkl012_large_400x400.jpg'
        ];
        
        testUrls.forEach(url => {
            const original = convertToOriginalUrl(url);

        });
    };
    
    // 添加图片预检查测试函数
    window.testSheinImageValidation = function() {

        
        const testUrls = [
            'https://img.ltwebstatic.com/images3_pi/2024/04/16/1713236_thumbnail_405x552.jpg',
            'https://img.ltwebstatic.com/images3_spmp/2025/07/17/1717578_thumbnail_405x552.jpg',
            'https://example.com/test.xml',
            'https://example.com/style.css',
            'https://img.shein.com/invalid.txt'
        ];
        
        testUrls.forEach(url => {
            const isValid = isValidImage(url);

        });
    };
    

});
    