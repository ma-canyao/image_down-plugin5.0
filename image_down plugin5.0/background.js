let downloadQueue = [];
let isDownloading = false;
const MAX_CONCURRENT = 15; // 增加并发数
const MAX_QUEUE_SIZE = 300; // 设置队列最大数量

let downloadStats = {
    downloadedCount: 0,
    failedCount: 0
};

// 添加图片下载处理监听器
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'downloadImages') {
        const { images } = message;
        
        // 检查队列是否已满
        const currentQueueSize = downloadQueue.filter(task => task.status === 'pending').length;
        const remainingSlots = MAX_QUEUE_SIZE - currentQueueSize;
        
        if (remainingSlots <= 0) {
            sendResponse({
                success: false,
                message: `下载队列已满 (${MAX_QUEUE_SIZE}个)，请等待当前下载完成后再继续`,
                queueFull: true
            });
            return true;
        }
        
        // 如果新图片数量超过剩余槽位，只添加能容纳的部分
        const imagesToAdd = images.slice(0, remainingSlots);
        const rejectedCount = images.length - imagesToAdd.length;
        
        // 批量添加到下载队列，提高效率
        const timestamp = Date.now();
        imagesToAdd.forEach((image, index) => {
            const fileName = `${image.folder}/${timestamp}_${index}_${image.id}${image.ext}`;
            downloadQueue.push({
                url: image.url,
                filename: fileName,
                status: 'pending',
                downloadId: null
            });
        });
        
        // 立即开始处理下载队列
        processDownloadQueue();
        
        // 发送响应
        let responseMessage = `已添加 ${imagesToAdd.length} 张图片到下载队列`;
        if (rejectedCount > 0) {
            responseMessage += `，${rejectedCount} 张图片因队列已满被拒绝`;
        }
        
        sendResponse({
            success: true,
            message: responseMessage,
            addedCount: imagesToAdd.length,
            rejectedCount: rejectedCount,
            queueSize: currentQueueSize + imagesToAdd.length
        });
        
        return true;
    }
    
    if (message.action === 'getDownloadStats') {
        sendResponse(downloadStats);
        return true;
    }
    
    if (message.action === 'resetStats') {
        downloadStats = {
            downloadedCount: 0,
            failedCount: 0
        };
        updatePopupStats();
        sendResponse({ success: true });
        return true;
    }
    
    if (message.action === 'getQueueStatus') {
        const pendingCount = downloadQueue.filter(task => task.status === 'pending').length;
        const downloadingCount = downloadQueue.filter(task => task.status === 'downloading').length;
        const completedCount = downloadQueue.filter(task => task.status === 'completed').length;
        const failedCount = downloadQueue.filter(task => task.status === 'failed').length;
        
        sendResponse({
            success: true,
            queueStatus: {
                pending: pendingCount,
                downloading: downloadingCount,
                completed: completedCount,
                failed: failedCount,
                total: downloadQueue.length,
                maxSize: MAX_QUEUE_SIZE,
                availableSlots: MAX_QUEUE_SIZE - pendingCount
            }
        });
        return true;
    }
});

function processDownloadQueue() {
    if (isDownloading || downloadQueue.length === 0) return;

    isDownloading = true;
    const batch = downloadQueue.filter(task => task.status === 'pending').slice(0, MAX_CONCURRENT);

    batch.forEach(task => {
        task.status = 'downloading';

        chrome.downloads.download({
            url: task.url,
            filename: task.filename,
            conflictAction: 'uniquify'
        }, downloadId => {
            if (downloadId) {
                task.downloadId = downloadId;
                console.log(`开始下载: ${task.filename}`);
            } else {
                task.status = 'failed';
                downloadStats.failedCount++;
                console.error(`下载启动失败: ${task.url}`);
                updatePopupStats();
            }
        });
    });

    setTimeout(() => {
        isDownloading = false;
        processDownloadQueue();
    }, 80); // 减少间隔时间
}

chrome.downloads.onChanged.addListener((delta) => {
    if (!delta.id || !delta.state) return;

    const task = downloadQueue.find(t => t.downloadId === delta.id);
    if (!task) return;

    if (delta.state.current === 'complete') {
        task.status = 'completed';
        downloadStats.downloadedCount++;
        console.log(`下载完成: ${task.filename}`);
        updatePopupStats();
    } else if (delta.state.current === 'interrupted') {
        task.status = 'failed';
        downloadStats.failedCount++;
        console.error(`下载失败: ${task.filename}`);
        updatePopupStats();
    }
});

function updatePopupStats() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, {
                action: 'updateDownloadStats',
                stats: downloadStats
            }).catch(err => {
                console.log('发送统计更新失败，可能是页面未加载content script:', err);
            });
        }
    });
}

// 初始化时重置统计
downloadStats = {
    downloadedCount: 0,
    failedCount: 0
};