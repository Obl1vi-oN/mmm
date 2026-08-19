import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    FlatList,
    StyleSheet,
    ActivityIndicator,
    Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { searchUsers, User } from '@/src/api/users';
import { createChat } from '@/src/api/chats';
import { upsertLocalChat } from '@/src/db/chats';

export default function SearchScreen() {
    const router = useRouter();
    const [query, setQuery] = useState('');
    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(false);
    const [creatingChat, setCreatingChat] = useState<number | null>(null);

    const performSearch = useCallback(async (searchQuery: string) => {
        if (searchQuery.trim().length < 2) {
            setUsers([]);
            return;
        }

        setLoading(true);
        try {
            const result = await searchUsers(searchQuery.trim());
            setUsers(result);
        } catch (error) {
            console.error('Ошибка поиска пользователей:', error);
            Alert.alert('Ошибка', 'Не удалось выполнить поиск');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            performSearch(query);
        }, 400);

        return () => clearTimeout(timer);
    }, [query, performSearch]);

    const handleSelectUser = async (user: User) => {
        setCreatingChat(user.id);
        try {
            const chat = await createChat(user.id);
            await upsertLocalChat(chat);
            router.push(`/chat/${chat.id}`);
        } catch (error: any) {
            console.error('Ошибка создания чата:', error);
            Alert.alert('Ошибка', 'Не удалось создать чат');
        } finally {
            setCreatingChat(null);
        }
    };

    const renderUser = ({ item }: { item: User }) => (
        <TouchableOpacity
            style={styles.userItem}
            onPress={() => handleSelectUser(item)}
            disabled={creatingChat === item.id}
        >
            <View style={styles.avatar}>
                <Text style={styles.avatarText}>{item.name[0]?.toUpperCase() || '?'}</Text>
            </View>
            <View style={styles.userInfo}>
                <Text style={styles.userName}>{item.name}</Text>
                <Text style={styles.userEmail}>{item.email}</Text>
            </View>
            {creatingChat === item.id && (
                <ActivityIndicator size="small" color="#8b5cf6" />
            )}
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.title}>Поиск пользователей</Text>
            </View>

            <View style={styles.searchContainer}>
                <TextInput
                    style={styles.input}
                    placeholder="Введите имя или email"
                    placeholderTextColor="#8e8e93"
                    autoCapitalize="none"
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                />
            </View>

            {loading && users.length === 0 && (
                <ActivityIndicator size="large" color="#8b5cf6" style={{ marginTop: 20 }} />
            )}

            {!loading && query.trim().length >= 2 && users.length === 0 && (
                <Text style={styles.emptyText}>Пользователи не найдены</Text>
            )}

            {query.trim().length < 2 && (
                <Text style={styles.hintText}>Введите минимум 2 символа</Text>
            )}

            <FlatList
                data={users}
                keyExtractor={(item) => item.id.toString()}
                renderItem={renderUser}
                keyboardShouldPersistTaps="handled"
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#1e1e24' },
    header: {
        paddingTop: 60,
        paddingHorizontal: 16,
        paddingBottom: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#2b2b36',
    },
    title: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
    searchContainer: { padding: 16 },
    input: {
        backgroundColor: '#2b2b36',
        color: '#ffffff',
        borderRadius: 12,
        paddingHorizontal: 16,
        paddingVertical: 14,
        fontSize: 16,
    },
    userItem: {
        flexDirection: 'row',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#2b2b36',
        alignItems: 'center',
    },
    avatar: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: '#8b5cf6',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 16,
    },
    avatarText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
    userInfo: { flex: 1 },
    userName: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 4 },
    userEmail: { color: '#8e8e93', fontSize: 14 },
    emptyText: { color: '#8e8e93', fontSize: 16, textAlign: 'center', marginTop: 40 },
    hintText: { color: '#8e8e93', fontSize: 14, textAlign: 'center', marginTop: 20 },
});
