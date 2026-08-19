import React, { useState, useCallback } from 'react';
import {
    View,
    Text,
    FlatList,
    TouchableOpacity,
    StyleSheet,
    ActivityIndicator,
    RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuthStore } from '@/src/store/useAuthStore';
import { useChatsWebSockets } from '@/src/hooks/useChatsWebSockets';
import { getLocalChats, syncChats, Chat } from '@/src/db/chats';
import { getChats } from '@/src/api/chats';

export default function ChatsListScreen() {
    const router = useRouter();
    const logout = useAuthStore((state) => state.logout);
    const [chats, setChats] = useState<Chat[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const loadChats = useCallback(async (showLoading = true) => {
        if (showLoading) setLoading(true);

        try {
            // 1. Моментально показываем локальные чаты
            const localChats = await getLocalChats();
            setChats(localChats);

            // 2. Тихо идем на сервер за свежими данными
            const serverChats = await getChats();

            // 3. Сохраняем в SQLite
            await syncChats(serverChats);

            // 4. Обновляем UI свежими данными
            const updatedChats = await getLocalChats();
            setChats(updatedChats);
        } catch (error) {
            console.error('Ошибка синхронизации чатов:', error);
        } finally {
            if (showLoading) setLoading(false);
            setRefreshing(false);
        }
    }, []);

    const chatIds = chats.map((chat) => chat.id);
    const currentUserId = useAuthStore((state) => state.user?.id);

    useChatsWebSockets({
        chatIds,
        currentUserId,
        onUpdate: () => {
            loadChats();
        },
    });

    useFocusEffect(
        useCallback(() => {
            let isActive = true;

            const setup = async () => {
                if (isActive) {
                    await loadChats();
                }
            };

            setup();

            return () => {
                isActive = false;
            };
        }, [loadChats])
    );

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        loadChats(false);
    }, [loadChats]);

    const formatTime = (dateString: string | null) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        const now = new Date();
        const isToday = date.toDateString() === now.toDateString();

        if (isToday) {
            return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        return date.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
    };

    const renderChat = ({ item }: { item: Chat }) => (
        <TouchableOpacity
            style={styles.chatItem}
            onPress={() => router.push(`/chat/${item.id}`)}
        >
            <View style={styles.avatar}>
                <Text style={styles.avatarText}>{item.name ? item.name[0].toUpperCase() : '#'}</Text>
            </View>
            <View style={styles.chatInfo}>
                <View style={styles.chatHeader}>
                    <Text style={styles.chatName} numberOfLines={1}>
                        {item.name || `Чат #${item.id}`}
                    </Text>
                    <Text style={styles.timeText}>{formatTime(item.last_message_at || item.updated_at)}</Text>
                </View>
                <View style={styles.chatFooter}>
                    <Text style={styles.lastMessage} numberOfLines={1}>
                        {item.last_message || 'Нет сообщений'}
                    </Text>
                    {item.unread_count > 0 && (
                        <View style={styles.badge}>
                            <Text style={styles.badgeText}>{item.unread_count}</Text>
                        </View>
                    )}
                </View>
            </View>
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.title}>Чаты</Text>
                <TouchableOpacity onPress={logout}>
                    <Text style={styles.logoutText}>Выйти</Text>
                </TouchableOpacity>
            </View>

            {loading && chats.length === 0 ? (
                <ActivityIndicator size="large" color="#8b5cf6" style={{ marginTop: 40 }} />
            ) : chats.length === 0 ? (
                <View style={styles.emptyContainer}>
                    <Text style={styles.emptyTitle}>Нет чатов</Text>
                    <Text style={styles.emptyText}>
                        Перейдите во вкладку «Поиск», чтобы найти пользователя и начать переписку
                    </Text>
                </View>
            ) : (
                <FlatList
                    data={chats}
                    keyExtractor={(item) => item.id.toString()}
                    renderItem={renderChat}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#8b5cf6" />
                    }
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#1e1e24' },
    header: {
        paddingTop: 60,
        paddingHorizontal: 16,
        paddingBottom: 16,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: '#2b2b36',
    },
    title: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
    logoutText: { color: '#ef4444', fontSize: 15, fontWeight: '600' },
    chatItem: {
        flexDirection: 'row',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#2b2b36',
        alignItems: 'center',
    },
    avatar: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: '#8b5cf6',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 16,
    },
    avatarText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
    chatInfo: { flex: 1 },
    chatHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4,
    },
    chatName: { color: '#fff', fontSize: 16, fontWeight: 'bold', flex: 1, marginRight: 8 },
    timeText: { color: '#8e8e93', fontSize: 12 },
    chatFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    lastMessage: { color: '#8e8e93', fontSize: 14, flex: 1, marginRight: 8 },
    badge: {
        minWidth: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: '#8b5cf6',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 6,
    },
    badgeText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
    emptyContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 40,
    },
    emptyTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 12 },
    emptyText: { color: '#8e8e93', fontSize: 15, textAlign: 'center', lineHeight: 22 },
});
