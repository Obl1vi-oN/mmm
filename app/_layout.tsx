import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { useAuthStore } from '@/src/store/useAuthStore';
import { View, ActivityIndicator } from 'react-native';
import { initDatabase } from '@/src/db/database';
import { useNetworkSync } from '@/src/hooks/useNetworkSync';

export default function RootLayout() {
    const { isHydrated, token, hydrate } = useAuthStore();
    const segments = useSegments();
    const router = useRouter();

    useNetworkSync();

    // При запуске приложения инициализируем БД и восстанавливаем сессию
    useEffect(() => {
        const setupApp = async () => {
            try {
                await initDatabase();
            } catch (error) {
                console.error('Ошибка инициализации БД:', error);
            }
            await hydrate();
        };

        setupApp();
    }, []);

    // Если токен есть, а пользователь не загружен — подгружаем его с сервера
    useEffect(() => {
        const loadUser = async () => {
            if (isHydrated && token && !useAuthStore.getState().user) {
                await useAuthStore.getState().fetchUser();
                // Если после загрузки пользователя токен сбросился (ошибка) — редирект на логин
                if (!useAuthStore.getState().token) {
                    router.replace('/(auth)/login');
                }
            }
        };

        loadUser();
    }, [isHydrated, token]);

    // Логика автоматических редиректов
    useEffect(() => {
        if (!isHydrated) return;

        // Проверяем, находится ли пользователь в группе (auth)
        const inAuthGroup = segments[0] === '(auth)';

        if (!token && !inAuthGroup) {
            // Если токена нет, а мы пытаемся зайти в чаты -> кидаем на логин
            router.replace('/(auth)/login');
        } else if (token && inAuthGroup) {
            // Если токен есть, а мы на экране входа -> пускаем к чатам
            router.replace('/(tabs)');
        }
    }, [token, isHydrated, segments]);

    // Пока достаем токен из SecureStore, показываем спиннер
    if (!isHydrated) {
        return (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1e1e24' }}>
                <ActivityIndicator size="large" color="#9b59b6" />
            </View>
        );
    }

    return <Stack screenOptions={{ headerShown: false }} />;
}
