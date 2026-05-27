'use server';

/**
 * Fetches an image or other content from a LINE message ID and returns it as a Data URI.
 */
export async function getFileFromMessage(messageId: string, channelAccessToken: string): Promise<string | undefined> {
    try {
        if (!channelAccessToken) {
            console.error(`[line-utils] Missing Channel Access Token to fetch message content.`);
            return undefined;
        }

        const response = await fetch(`https://api-data.line.me/v2/bot/message/${messageId}/content`, {
            headers: {
                'Authorization': `Bearer ${channelAccessToken}`
            }
        });

        if (!response.ok) {
            const errorBody = await response.text();
            console.error(`[line-utils] Failed to fetch LINE content (ID: ${messageId}). Status: ${response.status}. Body: ${errorBody}`);
            return undefined;
        }

        const contentType = response.headers.get('Content-Type') || 'image/jpeg';
        const buffer = await response.arrayBuffer();
        const base64 = Buffer.from(buffer).toString('base64');
        
        return `data:${contentType};base64,${base64}`;

    } catch (error) {
        console.error(`[line-utils] Critical error getting file from LINE message (ID: ${messageId}):`, error);
        return undefined;
    }
}
