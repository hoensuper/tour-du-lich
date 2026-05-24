import Context from './Context';
import CryptoJS from 'crypto-js';

import cookies from 'js-cookie';

import { useEffect, useState, useRef } from 'react';
import { requestAuth, requestLogout } from '../config/UserRequest';
import { ToastContainer } from 'react-toastify';
import { requestGetCartByUserId } from '../config/CartRequest';

import { io } from 'socket.io-client';
import { requestGetConversationByUserId } from '../config/MessageRequest';

export function Provider({ children }) {
    const [dataUser, setDataUser] = useState({});
    const [dataCart, setDataCart] = useState({});
    const [counpon, setCounpon] = useState([]);
    const [usersWatchingProduct, setUsersWatchingProduct] = useState({});
    const [dataConversation, setDataConversation] = useState();
    const [newMessage, setNewMessage] = useState();

    const socketRef = useRef(null);

    const fetchAuth = async () => {
        try {
            const res = await requestAuth();
            const bytes = CryptoJS.AES.decrypt(res.metadata, import.meta.env.VITE_SECRET_CRYPTO);
            const originalText = bytes.toString(CryptoJS.enc.Utf8);
            if (!originalText) {
                console.error('Failed to decrypt data');
                return;
            }
            const user = JSON.parse(originalText);
            setDataUser(user);
        } catch (error) {
            console.error('Auth error:', error);
        }
    };

    const fetchCart = async () => {
        try {
            const res = await requestGetCartByUserId();
            setCounpon(res.metadata.coupon);
            setDataCart(res.metadata.cart);
        } catch (error) {
            console.error('Fetch cart error:', error);
        }
    };

    const fetchConversation = async () => {
        const res = await requestGetConversationByUserId();
        setDataConversation(res.metadata._id);
    };

    const logout = async () => {
        try {
            await requestLogout();
        } catch {
            // Dù API lỗi vẫn clear state để user thoát được
        }
        setDataUser({});
        setDataCart({});
        setCounpon([]);
    };

    useEffect(() => {
        const token = cookies.get('logged');

        if (!token) {
            return;
        }
        fetchAuth();
        fetchCart();
    }, []);

    useEffect(() => {
        if (dataUser?.isAdmin === false) {
            fetchConversation();
        }
    }, [dataUser]);

    useEffect(() => {
        if (!dataUser._id) return;

        const socket = io(import.meta.env.VITE_API_URL, {
            withCredentials: true,
        });

        socketRef.current = socket;

        socket.on('usersWatchingProduct', (data) => {
            setUsersWatchingProduct(data);
        });

        socket.on('new_message', (data) => {
            setNewMessage(data);
            // Reset sau 100ms để useEffect trong các component con luôn nhận được trigger mới
            setTimeout(() => setNewMessage(null), 100);
        });

        return () => {
            socket.disconnect();
        };
    }, [dataUser._id]);

    return (
        <Context.Provider
            value={{
                dataUser,
                fetchAuth,
                logout,
                dataCart,
                fetchCart,
                dataConversation,
                counpon,
                usersWatchingProduct,
                newMessage,
            }}
        >
            {children}
            <ToastContainer
                autoClose={3000}
                closeButton={true}
                closeOnClick={true}
                draggable={false}
                pauseOnHover={false}
            />
        </Context.Provider>
    );
}
