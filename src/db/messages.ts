import { db } from './database';
import * as crypto from 'expo-crypto';

export type MessageStatus = 'pending' | 'sent' | 'failed';
export type MessageType = 'text' | 'audio' | 'video';

export interface Message {
    id: string;
    chat_id: number;
    sender_id: number;
    type: MessageType;
    text: string | null;
    media_path: string | null;
    waveform: string | null;
    is_read: number;
    status: MessageStatus;
    created_at: string;
    updated_at: string;
}

export interface ServerMessage {
    id: string;
    chatId: number;
    senderId: number;
    type: MessageType;
    text: string | null;
    mediaUrl: string | null;
    waveform: number[] | null;
    status: 'sent' | 'read';
    createdAt: number;
}

// Создание сообщения (телефон генерирует UUID)
export const insertLocalMessage = async (
    chatId: number,
    senderId: number,
    text: string,
    type: MessageType = 'text'
): Promise<string> => {
    const messageId = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.runAsync(
        `INSERT INTO messages 
    (id, chat_id, sender_id, type, text, status, created_at, updated_at) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [messageId, chatId, senderId, type, text, 'pending', now, now]
    );

    return messageId;
};

// Получение сообщений для UI
export const getChatMessages = async (chatId: number): Promise<Message[]> => {
    return await db.getAllAsync<Message>(
        'SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC',
        [chatId]
    );
};

// Получение последнего времени сообщения в чате (для sync)
export const getLastMessageTimestamp = async (chatId: number): Promise<number> => {
    const result = await db.getFirstAsync<{ created_at: string }>(
        'SELECT created_at FROM messages WHERE chat_id = ? ORDER BY created_at DESC LIMIT 1',
        [chatId]
    );
    if (!result?.created_at) return 0;
    return new Date(result.created_at).getTime();
};

// Синхронизация сообщений с сервера (camelCase ответ от /messages/sync)
export const syncMessagesFromServer = async (chatId: number, serverMessages: ServerMessage[]) => {
    await db.withTransactionAsync(async () => {
        for (const msg of serverMessages) {
            const createdAt = new Date(msg.createdAt).toISOString();
            const waveformJson = msg.waveform ? JSON.stringify(msg.waveform) : null;

            await db.runAsync(
                `INSERT INTO messages 
                (id, chat_id, sender_id, type, text, media_path, waveform, is_read, status, created_at, updated_at) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET 
                is_read = excluded.is_read,
                status = 'sent',
                updated_at = excluded.updated_at`,
                [
                    msg.id,
                    msg.chatId,
                    msg.senderId,
                    msg.type || 'text',
                    msg.text || null,
                    msg.mediaUrl || null,
                    waveformJson,
                    msg.status === 'read' ? 1 : 0,
                    'sent',
                    createdAt,
                    createdAt,
                ]
            );
        }
    });
};

// Устаревшая функция для совместимости (snake_case ответ Laravel)
export const syncMessages = async (serverMessages: any[]) => {
    await db.withTransactionAsync(async () => {
        for (const msg of serverMessages) {
            await db.runAsync(
                `INSERT INTO messages 
                (id, chat_id, sender_id, type, text, media_path, waveform, is_read, status, created_at, updated_at) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET 
                status = 'sent',
                is_read = excluded.is_read`,
                [
                    msg.id,
                    msg.chat_id,
                    msg.sender_id,
                    msg.type || 'text',
                    msg.text || null,
                    msg.media_path || null,
                    msg.waveform || null,
                    msg.is_read ? 1 : 0,
                    'sent',
                    msg.created_at,
                    msg.updated_at,
                ]
            );
        }
    });
};

// Смена статуса при успешном ответе от сервера
export const markMessageAsSent = async (messageId: string) => {
    await db.runAsync(
        'UPDATE messages SET status = ? WHERE id = ?',
        ['sent', messageId]
    );
};

// Пометить сообщение как непрочитанное / проваленное
export const markMessageAsFailed = async (messageId: string) => {
    await db.runAsync(
        'UPDATE messages SET status = ? WHERE id = ?',
        ['failed', messageId]
    );
};

// Пометить все сообщения текущего пользователя в чате как прочитанные
// (используется когда собеседник прочитал наши сообщения)
export const markMyMessagesAsRead = async (chatId: number, userId: number) => {
    await db.runAsync(
        'UPDATE messages SET is_read = 1 WHERE chat_id = ? AND sender_id = ?',
        [chatId, userId]
    );
};

// Пометить все чужие сообщения в чате как прочитанные
// (используется когда мы заходим в чат и читаем сообщения собеседника)
export const markChatMessagesAsRead = async (chatId: number, userId: number) => {
    await db.runAsync(
        'UPDATE messages SET is_read = 1 WHERE chat_id = ? AND sender_id != ?',
        [chatId, userId]
    );
};

// Получить все pending сообщения для фоновой отправки
export const getPendingMessages = async (): Promise<Message[]> => {
    return await db.getAllAsync<Message>(
        'SELECT * FROM messages WHERE status = ? ORDER BY created_at ASC',
        ['pending']
    );
};

// Вставка или обновление сообщения из WebSocket
export const upsertMessage = async (msg: {
    id: string;
    chat_id: number;
    sender_id: number;
    type?: MessageType;
    text?: string | null;
    media_path?: string | null;
    waveform?: any;
    is_read?: boolean;
    created_at: string;
    updated_at?: string;
}) => {
    const exists = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM messages WHERE id = ?',
        [msg.id]
    );

    if (exists) {
        // Обновляем статус на sent, если сообщение было в pending
        // (серверное подтверждение через WebSocket пришло раньше HTTP-ответа)
        await db.runAsync(
            `UPDATE messages SET
                is_read = MAX(is_read, ?),
                status = CASE WHEN status = 'pending' THEN 'sent' ELSE status END,
                updated_at = ?
             WHERE id = ?`,
            [msg.is_read ? 1 : 0, msg.updated_at || msg.created_at, msg.id]
        );
        return;
    }

    await db.runAsync(
        `INSERT INTO messages 
        (id, chat_id, sender_id, type, text, media_path, waveform, is_read, status, created_at, updated_at) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            msg.id,
            msg.chat_id,
            msg.sender_id,
            msg.type || 'text',
            msg.text || null,
            msg.media_path || null,
            msg.waveform ? JSON.stringify(msg.waveform) : null,
            msg.is_read ? 1 : 0,
            'sent',
            msg.created_at,
            msg.updated_at || msg.created_at,
        ]
    );
};
