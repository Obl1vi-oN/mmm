import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    FlatList,
    StyleSheet,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
    Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useAuthStore } from '@/src/store/useAuthStore';
import { apiClient } from '@/src/api/client';
import { useChatWebSockets } from '@/src/hooks/useChatWebSockets';
import {
    getChatMessages,
    insertLocalMessage,
    markMessageAsSent,
    markMessageAsFailed,
    markChatMessagesAsRead,
    syncMessagesFromServer,
    getLastMessageTimestamp,
    Message,
} from '@/src/db/messages';
import { getLocalChatById, resetUnreadCount, updateChatLastMessage } from '@/src/db/chats';
import { getChatMessagesSync, markChatAsRead } from '@/src/api/chats';

export default function ChatScreen() {
    const { id } = useLocalSearchParams();
    const router = useRouter();
    const flatListRef = useRef<FlatList>(null);

    const chatId = id ? Number(Array.isArray(id) ? id[0] : id) : 0;
    const user = useAuthStore((state) => state.user);
    const userId = user?.id;

    const [messages, setMessages] = useState<Message[]>([]);
    const [inputText, setInputText] = useState('');
    const [chatName, setChatName] = useState<string>('Чат');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);

    const loadMessages = useCallback(async () => {
        const localData = await getChatMessages(chatId);
        setMessages(localData);
    }, [chatId]);

    const loadChatInfo = useCallback(async () => {
        const chat = await getLocalChatById(chatId);
        if (chat?.name) {
            setChatName(chat.name);
        }
    }, [chatId]);

    const syncWithServer = useCallback(async () => {
        try {
            const lastTimestamp = await getLastMessageTimestamp(chatId);
            const serverMessages = await getChatMessagesSync(chatId, lastTimestamp);

            if (serverMessages.length > 0) {
                await syncMessagesFromServer(chatId, serverMessages);
                await loadMessages();
                await loadChatInfo();
            }
        } catch (error) {
            console.error('Ошибка синхронизации сообщений:', error);
        }
    }, [chatId, loadMessages, loadChatInfo]);

    const markAsRead = useCallback(async () => {
        if (!userId) return;

        try {
            // Локально помечаем чужие сообщения как прочитанные
            await markChatMessagesAsRead(chatId, userId);
            // Сбрасываем счётчик непрочитанных в чате
            await resetUnreadCount(chatId);
            // Отправляем на сервер, чтобы собеседник увидел статус "прочитано"
            await markChatAsRead(chatId);
        } catch (error) {
            console.error('Ошибка пометки прочитанным:', error);
        }
    }, [chatId, userId]);

    // При фокусе экрана: загружаем локальные сообщения, синхронизируем с сервером, помечаем прочитанным
    useFocusEffect(
        useCallback(() => {
            let isActive = true;

            const setup = async () => {
                setLoading(true);
                await loadChatInfo();
                await loadMessages();
                await syncWithServer();
                if (isActive) {
                    await markAsRead();
                    await loadMessages();
                }
                if (isActive) {
                    setLoading(false);
                }
            };

            setup();

            return () => {
                isActive = false;
            };
        }, [loadMessages, loadChatInfo, syncWithServer, markAsRead])
    );

    useChatWebSockets({
        chatId,
        userId: userId || 0,
        onNewMessage: async () => {
            await loadMessages();
            await loadChatInfo();
            // Если экран активен, помечаем прочитанным и обновляем UI
            await markAsRead();
            await loadMessages();
            await loadChatInfo();
        },
        onMessagesRead: () => {
            loadMessages();
        },
    });

    const sendMessageToServer = useCallback(async (message: Message) => {
        try {
            console.log('Отправка сообщения на сервер:', {
                id: message.id,
                chat_id: message.chat_id,
                sender_id: message.sender_id,
                text: message.text,
                type: message.type,
            });

            const response = await apiClient.post('/messages', {
                id: message.id,
                chat_id: message.chat_id,
                sender_id: message.sender_id,
                text: message.text,
                type: message.type,
            });

            console.log('Ответ сервера:', response.data);

            await markMessageAsSent(message.id);
            await updateChatLastMessage(
                message.chat_id,
                message.text || '',
                message.created_at
            );
        } catch (error: any) {
            console.error('Ошибка отправки сообщения:', error.response?.data || error.message);
            await markMessageAsFailed(message.id);
            throw error;
        }
    }, []);

    const handleSend = async () => {
        const trimmedText = inputText.trim();
        if (!trimmedText) return;

        if (!userId) {
            Alert.alert('Ошибка', 'Пользователь не авторизован');
            return;
        }

        if (chatId <= 0) {
            Alert.alert('Ошибка', 'Некорректный идентификатор чата');
            return;
        }

        setInputText('');

        const messageId = await insertLocalMessage(chatId, userId, trimmedText);
        await loadMessages();
        await updateChatLastMessage(chatId, trimmedText, new Date().toISOString());

        setSending(true);
        try {
            const localMessage = await getChatMessages(chatId).then((msgs) =>
                msgs.find((m) => m.id === messageId)
            );
            if (localMessage) {
                await sendMessageToServer(localMessage);
                await loadMessages();
            }
        } catch (error: any) {
            console.error('Ошибка в handleSend:', error);
            Alert.alert('Ошибка отправки', error.message || 'Не удалось отправить сообщение');
        } finally {
            setSending(false);
        }
    };

    const retrySend = async (message: Message) => {
        if (message.status !== 'failed' && message.status !== 'pending') return;

        await sendMessageToServer(message);
        await loadMessages();
    };

    const formatTime = (dateString: string) => {
        return new Date(dateString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const renderStatus = (status: Message['status'], isRead: number) => {
        if (status === 'pending') return '🕒';
        if (status === 'failed') return '⚠️';
        if (isRead) return '✓✓';
        return '✓';
    };

    const renderMessage = ({ item }: { item: Message }) => {
        const isMyMessage = item.sender_id === userId;

        return (
            <TouchableOpacity
                activeOpacity={isMyMessage && item.status === 'failed' ? 0.7 : 1}
                onPress={() => {
                    if (isMyMessage && item.status === 'failed') {
                        Alert.alert('Повторить отправку?', '', [
                            { text: 'Отмена', style: 'cancel' },
                            { text: 'Повторить', onPress: () => retrySend(item) },
                        ]);
                    }
                }}
            >
                <View style={[styles.messageBubble, isMyMessage ? styles.myBubble : styles.theirBubble]}>
                    <Text style={styles.messageText}>{item.text}</Text>
                    <View style={styles.metaContainer}>
                        <Text style={styles.timeText}>{formatTime(item.created_at)}</Text>
                        {isMyMessage && (
                            <Text style={[styles.statusText, item.status === 'failed' && styles.statusFailed]}>
                                {renderStatus(item.status, item.is_read)}
                            </Text>
                        )}
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    if (!userId) {
        return (
            <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="large" color="#8b5cf6" />
            </View>
        );
    }

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
            <View style={styles.header}>
                <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                    <Text style={styles.backText}>←</Text>
                </TouchableOpacity>
                <Text style={styles.headerTitle} numberOfLines={1}>
                    {chatName}
                </Text>
                <View style={styles.backButton} />
            </View>

            {loading && messages.length === 0 ? (
                <ActivityIndicator size="large" color="#8b5cf6" style={{ marginTop: 40 }} />
            ) : (
                <FlatList
                    ref={flatListRef}
                    data={messages.slice().reverse()}
                    keyExtractor={(item) => item.id}
                    renderItem={renderMessage}
                    inverted
                    contentContainerStyle={styles.listContent}
                    keyboardShouldPersistTaps="handled"
                    maintainVisibleContentPosition={{
                        minIndexForVisible: 0,
                    }}
                />
            )}

            <View style={styles.inputContainer}>
                <TextInput
                    style={styles.input}
                    placeholder="Сообщение..."
                    placeholderTextColor="#8e8e93"
                    value={inputText}
                    onChangeText={setInputText}
                    multiline
                    maxLength={2000}
                />
                <TouchableOpacity
                    style={[styles.sendButton, (!inputText.trim() || sending) && styles.sendButtonDisabled]}
                    onPress={handleSend}
                    disabled={!inputText.trim() || sending}
                >
                    {sending ? (
                        <ActivityIndicator size="small" color="#fff" />
                    ) : (
                        <Text style={styles.sendButtonText}>➔</Text>
                    )}
                </TouchableOpacity>
            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#1e1e24' },
    header: {
        paddingTop: 60,
        paddingHorizontal: 16,
        paddingBottom: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottomWidth: 1,
        borderBottomColor: '#2b2b36',
    },
    backButton: { width: 40, alignItems: 'flex-start' },
    backText: { color: '#8b5cf6', fontSize: 28, fontWeight: 'bold' },
    headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold', flex: 1, textAlign: 'center' },
    listContent: { padding: 16 },
    messageBubble: {
        maxWidth: '80%',
        padding: 12,
        borderRadius: 16,
        marginBottom: 8,
    },
    myBubble: {
        alignSelf: 'flex-end',
        backgroundColor: '#8b5cf6',
        borderBottomRightRadius: 4,
    },
    theirBubble: {
        alignSelf: 'flex-start',
        backgroundColor: '#2b2b36',
        borderBottomLeftRadius: 4,
    },
    messageText: { color: '#ffffff', fontSize: 16 },
    metaContainer: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4, alignItems: 'center' },
    timeText: { color: 'rgba(255,255,255,0.6)', fontSize: 11, marginRight: 4 },
    statusText: { fontSize: 11, color: 'rgba(255,255,255,0.7)' },
    statusFailed: { color: '#ef4444' },
    inputContainer: {
        flexDirection: 'row',
        padding: 12,
        backgroundColor: '#1e1e24',
        borderTopWidth: 1,
        borderTopColor: '#2b2b36',
        alignItems: 'flex-end',
    },
    input: {
        flex: 1,
        backgroundColor: '#2b2b36',
        color: '#ffffff',
        borderRadius: 20,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 12,
        maxHeight: 120,
        fontSize: 16,
    },
    sendButton: {
        backgroundColor: '#8b5cf6',
        width: 44,
        height: 44,
        borderRadius: 22,
        justifyContent: 'center',
        alignItems: 'center',
        marginLeft: 12,
        marginBottom: 2,
    },
    sendButtonDisabled: { backgroundColor: '#4b4b5a' },
    sendButtonText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
});
