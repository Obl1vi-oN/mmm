import { db } from './database';

export interface Chat {
    id: number;
    name: string | null;
    is_group: number;
    avatar_url: string | null;
    last_message: string | null;
    last_message_at: string | null;
    unread_count: number;
    updated_at: string;
}

// Получение чатов из локальной БД (мгновенно для UI)
export const getLocalChats = async (): Promise<Chat[]> => {
    return await db.getAllAsync<Chat>(
        'SELECT * FROM chats ORDER BY COALESCE(last_message_at, updated_at) DESC'
    );
};

// Получение одного чата по id
export const getLocalChatById = async (chatId: number): Promise<Chat | null> => {
    const chats = await db.getAllAsync<Chat>('SELECT * FROM chats WHERE id = ?', [chatId]);
    return chats[0] || null;
};

// Синхронизация: Laravel -> SQLite
export const syncChats = async (serverChats: any[]) => {
    await db.withTransactionAsync(async () => {
        for (const chat of serverChats) {
            const lastMessage = chat.messages?.[0];
            const lastMessageText = lastMessage?.text || null;
            const lastMessageAt = lastMessage?.created_at || chat.updated_at;

            // Для личных чатов Laravel уже подменяет name на имя собеседника.
            // Если вдруг name пустой — берём первого участника как fallback.
            let chatName = chat.name || null;
            if (!chatName && chat.users && chat.users.length > 0) {
                chatName = chat.users[0].name;
            }

            await db.runAsync(
                `INSERT INTO chats (id, name, is_group, avatar_url, last_message, last_message_at, unread_count, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    avatar_url = excluded.avatar_url,
                    last_message = excluded.last_message,
                    last_message_at = excluded.last_message_at,
                    unread_count = excluded.unread_count,
                    updated_at = excluded.updated_at`,
                [
                    chat.id,
                    chatName,
                    chat.is_group ? 1 : 0,
                    chat.avatar_url || null,
                    lastMessageText,
                    lastMessageAt,
                    chat.unread_count || 0,
                    chat.updated_at,
                ]
            );
        }
    });
};

// Сохранение или обновление одного чата (например, при создании нового)
export const upsertLocalChat = async (chat: any) => {
    const lastMessage = chat.messages?.[0];
    const lastMessageText = lastMessage?.text || null;
    const lastMessageAt = lastMessage?.created_at || chat.updated_at;

    let chatName = chat.name || null;
    if (!chatName && chat.users && chat.users.length > 0) {
        chatName = chat.users[0].name;
    }

    await db.runAsync(
        `INSERT INTO chats (id, name, is_group, avatar_url, last_message, last_message_at, unread_count, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            avatar_url = excluded.avatar_url,
            last_message = excluded.last_message,
            last_message_at = excluded.last_message_at,
            unread_count = excluded.unread_count,
            updated_at = excluded.updated_at`,
        [
            chat.id,
            chatName,
            chat.is_group ? 1 : 0,
            chat.avatar_url || null,
            lastMessageText,
            lastMessageAt,
            chat.unread_count || 0,
            chat.updated_at,
        ]
    );
};

// Обновление последнего сообщения в чате (используется при получении нового сообщения)
export const updateChatLastMessage = async (
    chatId: number,
    text: string,
    createdAt: string,
    incrementUnread: boolean = false
) => {
    const unreadDelta = incrementUnread ? 1 : 0;
    await db.runAsync(
        `UPDATE chats
         SET last_message = ?,
             last_message_at = ?,
             unread_count = unread_count + ?,
             updated_at = ?
         WHERE id = ?`,
        [text, createdAt, unreadDelta, createdAt, chatId]
    );
};

// Сброс счётчика непрочитанных
export const resetUnreadCount = async (chatId: number) => {
    await db.runAsync('UPDATE chats SET unread_count = 0 WHERE id = ?', [chatId]);
};
