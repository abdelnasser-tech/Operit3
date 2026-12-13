/*
METADATA
{
    "api_version": "2.0.0",
    "name": "douyin_download",

    "display_name": {
        "zh": "抖音下载工具",
        "en": "Douyin Download Tool"
    },
    "description": { "zh": "抖音工具包，提供从分享链接或分享口令中提取并下载无水印视频的功能。", "en": "Douyin toolkit for extracting and downloading watermark-free videos from share links or share codes." },
    "enabledByDefault": true,
    "category": "Media",
    "tools": [
        {
            "name": "get_douyin_download_link",
            "description": { "zh": "解析抖音分享链接或口令，下载无水印视频到本地", "en": "Parse a Douyin share link/code and download a watermark-free video to local storage." },
            "parameters": [
                {
                    "name": "input",
                    "description": { "zh": "抖音分享链接或包含链接的分享口令文本", "en": "Douyin share link, or share-code text that contains a link." },
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "get_douyin_video_info",
            "description": { "zh": "解析抖音分享链接或口令，仅获取视频信息和无水印下载链接，不下载视频", "en": "Parse a Douyin share link/code and return video info + watermark-free download URL (without downloading)." },
            "parameters": [
                {
                    "name": "input",
                    "description": { "zh": "抖音分享链接或包含链接的分享口令文本", "en": "Douyin share link, or share-code text that contains a link." },
                    "type": "string",
                    "required": true
                }
            ]
        }
    ]
}*/
const douyin = (function () {
    /**
     * 包装函数调用，提供标准化的成功/错误处理
     */
    async function douyin_wrap<T, U>(
        func: (params: T) => Promise<U>,
        params: T,
        successMessage: string,
        failMessage: string
    ): Promise<void> {
        try {
            console.log(`Starting function: ${func.name || 'anonymous function'}`);
            const result = await func(params);
            complete({ success: true, message: successMessage, data: result });
        } catch (error: unknown) {
            console.error(`Function ${func.name || 'anonymous function'} failed! Error: ${error instanceof Error ? error.message : String(error)}`);
            complete({ success: false, message: `${failMessage}: ${error instanceof Error ? error.message : String(error)}`, error_stack: error instanceof Error ? error.stack : undefined });
        }
    }

    const client = OkHttp.newClient();

    // 抖音相关URL模式
    const DOUYIN_URL_PATTERNS = [
        /https?:\/\/v\.douyin\.com\/[^\s]+/,
        /https?:\/\/www\.douyin\.com\/video\/[0-9]+/,
        /https?:\/\/www\.douyin\.com\/share\/video\/[0-9]+/
    ];

    /**
     * 从文本中提取抖音链接
     */
    function extractDouyinUrl(text: string): string | null {
        for (const pattern of DOUYIN_URL_PATTERNS) {
            const match = text.match(pattern);
            if (match) {
                return match[0];
            }
        }
        return null;
    }

    /**
     * 解析抖音分享链接，获取视频信息
     */
    async function resolveDouyinUrl(shareUrl: string): Promise<{ videoId: string, downloadUrl: string, videoTitle: string }> {
        try {
            console.log(`Parsing Douyin link: ${shareUrl}`);

            const request = client.newRequest()
                .url(shareUrl)
                .method('GET')
                .headers({
                    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/121.0.2277.107 Version/17.0 Mobile/15E148 Safari/604.1",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
                    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
                    "Connection": "keep-alive"
                });

            const response = await request.build().execute();

            if (!response.isSuccessful()) {
                throw new Error(`Link parsing failed (${response.statusCode})`);
            }

            const html = response.content;

            // 尝试从ROUTER_DATA中提取视频信息
            const routerDataMatch = html.match(/window\._ROUTER_DATA\s*=\s*({[\s\S]*?})<\/script>/);
            if (routerDataMatch && routerDataMatch[1]) {
                try {
                    const routerData = JSON.parse(routerDataMatch[1]);
                    // The actual key might vary, let's find it dynamically
                    const pageDataKey = Object.keys(routerData.loaderData).find(k => k.includes('/page'));
                    if (!pageDataKey) {
                        throw new Error("Cannot find page data in _ROUTER_DATA");
                    }
                    const videoData = routerData.loaderData[pageDataKey]?.videoInfoRes?.item_list?.[0];

                    if (videoData) {
                        const videoId = videoData.aweme_id;
                        const videoTitle = videoData.desc;
                        const watermarkedUrl = videoData.video?.play_addr?.url_list?.[0];

                        if (videoId && videoTitle && watermarkedUrl) {
                            console.log(`Found video information through _ROUTER_DATA: ID=${videoId}`);
                            const downloadUrl = watermarkedUrl.replace("playwm", "play");
                            return { videoId, downloadUrl, videoTitle };
                        }
                    }
                } catch (e: unknown) {
                    console.error(`Failed to parse _ROUTER_DATA JSON: ${e instanceof Error ? e.message : String(e)}`);
                }
            }

            throw new Error("Cannot parse _ROUTER_DATA from HTML");

        } catch (error) {
            console.error(`Error parsing Douyin link: ${error instanceof Error ? error.message : String(error)}`);
            throw error;
        }
    }

    /**
     * 获取抖音视频的无水印下载链接并下载视频
     */
    async function get_douyin_download_link(params: { input: string }): Promise<string> {
        const { input } = params;

        if (!input) {
            throw new Error("Input must not be empty");
        }

        console.log("Getting and downloading Douyin video without watermark...");

        try {
            // 1. 提取和解析URL
            const douyinUrl = extractDouyinUrl(input);
            if (!douyinUrl) {
                throw new Error("No valid Douyin link found");
            }
            console.log(`Found Douyin link: ${douyinUrl}`);

            // 2. 解析链接并获取所有需要的视频信息
            console.log("Parsing share link...");
            const { videoId, downloadUrl, videoTitle: rawVideoTitle } = await resolveDouyinUrl(douyinUrl);
            console.log(`Parsed video ID: ${videoId}`);
            console.log(`Got no-watermark download link: ${downloadUrl}`);

            // 获取视频标题（用于文件命名）
            let videoTitle = (rawVideoTitle || `douyin_${videoId}`).trim();
            // 替换文件名中的非法字符
            videoTitle = videoTitle.replace(/[\\/:*?"<>|]/g, '_');

            // 逐级创建目录并下载视频
            const baseDir = getPluginConfigDir("douyin_download");
            const destinationDir = `${baseDir}/downloads`;
            const destinationPath = `${destinationDir}/${videoTitle}_${videoId}.mp4`;

            console.log(`Ensuring directory exists: ${destinationDir}`);
            // 逐级创建目录以确保路径存在
            const dirsToCreate = [baseDir, destinationDir];
            for (const dir of dirsToCreate) {
                const mkdirResult = await Tools.Files.mkdir(dir);
                if (!mkdirResult.successful) {
                    // 忽略"Directory already exists"的错误，但记录其他可能的错误
                    console.warn(`Creating directory '${dir}' failed (may already exist): ${mkdirResult.details}`);
                }
            }

            console.log(`Starting video download to: ${destinationPath}`);
            const downloadResult = await Tools.Files.download(downloadUrl, destinationPath);

            if (!downloadResult.successful) {
                throw new Error(`Video download failed: ${downloadResult.details}`);
            }

            const successMessage = `Video "${videoTitle}" downloaded successfully to: ${destinationPath}`;
            console.log(successMessage);
            return successMessage;

        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(`Processing failed: ${message}`);
            // 重新抛出错误，以便包装器可以捕获它
            throw new Error(message);
        }
    }

    /**
     * 获取抖音视频信息和无水印下载链接（不下载视频）
     */
    async function get_douyin_video_info(params: { input: string }): Promise<{ videoId: string; videoTitle: string; downloadUrl: string; originalUrl: string }> {
        const { input } = params;

        if (!input) {
            throw new Error("Input must not be empty");
        }

        console.log("Parsing Douyin video information...");

        try {
            // 1. 提取URL
            const douyinUrl = extractDouyinUrl(input);
            if (!douyinUrl) {
                throw new Error("No valid Douyin link found");
            }
            console.log(`Found Douyin link: ${douyinUrl}`);

            // 2. 解析链接并获取视频信息
            console.log("Parsing share link...");
            const { videoId, downloadUrl, videoTitle } = await resolveDouyinUrl(douyinUrl);
            console.log(`Parsed video ID: ${videoId}`);
            console.log(`Got no-watermark download link: ${downloadUrl}`);
            console.log(`Video title: ${videoTitle}`);

            const result = {
                videoId,
                videoTitle,
                downloadUrl,
                originalUrl: douyinUrl
            };

            console.log("Video information parsed successfully");
            return result;

        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(`Parsing failed: ${message}`);
            throw new Error(message);
        }
    }

    //region 测试函数
    /**
     * 抖音工具功能测试主函数
     */
    async function main() {
        console.log("Starting Douyin tool feature test...");
        await test_download_link();
        const summary = `Douyin download tool test complete!\n` +
            `Download feature tested`;
        console.log(`\n${summary}`);
        return summary;
    }

    /**
     * 测试下载功能
     */
    async function test_download_link() {
        const testUrl = "3.00 05/24 Z@M.JI TLW:/ 这里有几首melodic dubstep，看你认识几个 # 电子音乐 # 音乐分享 # 顶级旋律 # 热门音乐🔥百听不厌 # 戴上耳机  https://v.douyin.com/AT8AfEbuP_k/ 复制此链接，打开Dou音搜索，直接观看视频！"; // 使用真实分享文本进行测试
        console.log(`1. Testing video download (with real share text)`);
        // 我们预期这个调用会成功提取URL并尝试下载
        try {
            const result = await get_douyin_download_link({ input: testUrl });
            console.log(`Download feature test succeeded, result: ${result}`);
            return result;
        } catch (e) {
            const errorMessage = e instanceof Error ? e.message : String(e);
            console.error(`Download feature test failed: ${errorMessage}`);
            // 在测试中，即使是预期的失败，也应该被视为一个需要注意的问题
            throw e;
        }
    }
    //endregion

    return {
        get_douyin_download_link: (params: { input: string; }) => douyin_wrap(get_douyin_download_link, params, 'Douyin video download complete', 'Douyin video download failed'),
        get_douyin_video_info: (params: { input: string; }) => douyin_wrap(get_douyin_video_info, params, 'Douyin video information fetched', 'Douyin video information fetch failed'),
        main: (params: Record<string, never>) => douyin_wrap(main, params, 'Douyin tool test complete', 'Douyin tool test failed'),
        test_download_link: (params: Record<string, never>) => douyin_wrap(test_download_link, params, 'Download link fetch test succeeded', 'Download link fetch test failed'),
    };
})();

// 导出所有功能
exports.get_douyin_download_link = douyin.get_douyin_download_link;
exports.get_douyin_video_info = douyin.get_douyin_video_info;
exports.main = douyin.main;
exports.test_download_link = douyin.test_download_link;
