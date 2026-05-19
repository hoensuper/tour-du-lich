import { useState, useRef, useEffect } from 'react';
import { Button, Input, Spin, Avatar, Badge, Tooltip, Typography } from 'antd';
import { SendOutlined, RobotOutlined, UserOutlined, CloseOutlined, MessageOutlined } from '@ant-design/icons';
import { useStore } from '../hooks/useStore';
import { useNavigate } from 'react-router-dom';
import { requestChatbot, requestGetMessageChatbot } from '../config/UserRequest';

const { Text } = Typography;

function Chatbot() {
    const [isOpen, setIsOpen] = useState(false);
    const [messages, setMessages] = useState([]);
    const [inputValue, setInputValue] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef(null);
    const [unreadCount, setUnreadCount] = useState(0);
    const { dataUser } = useStore();
    const navigate = useNavigate();

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => {
        const fetchMessageChatbot = async () => {
            try {
                const res = await requestGetMessageChatbot();
                setMessages(res.metadata);
            } catch (error) {
                console.error('Error fetching messages:', error);
                // Set default welcome message if no messages
                setMessages([
                    {
                        _id: 'welcome',
                        sender: 'bot',
                        content:
                            '👋 Xin chào! Tôi là AI Assistant tư vấn tour du lịch. Tôi có thể giúp bạn tìm tour phù hợp, tư vấn lịch trình, giá cả và nhiều thông tin khác. Bạn cần hỗ trợ gì? 😊',
                        timestamp: new Date(),
                    },
                ]);
            }
        };
        if (!dataUser._id) return;
        fetchMessageChatbot();
    }, [dataUser._id]);

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    // Reset unread count and scroll to latest message when opening chat
    useEffect(() => {
        if (isOpen) {
            setUnreadCount(0);
            setTimeout(scrollToBottom, 100);
        }
    }, [isOpen]);

    const handleSend = async () => {
        if (!inputValue.trim()) return;

        if (!dataUser._id) {
            // Show login prompt
            const shouldLogin = window.confirm(
                '🔐 Bạn cần đăng nhập để sử dụng chatbot. Bạn có muốn đăng nhập ngay bây giờ không?',
            );
            if (shouldLogin) {
                navigate('/login');
            }
            return;
        }

        // Add user message
        const userMessage = {
            _id: Date.now().toString(),
            sender: 'user',
            content: inputValue,
            timestamp: new Date(),
        };
        setMessages((prev) => [...prev, userMessage]);
        setInputValue('');
        setIsLoading(true);

        try {
            // Call API to get bot response
            const res = await requestChatbot({ question: inputValue });

            // Add bot response
            const botMessage = {
                _id: (Date.now() + 1).toString(),
                sender: 'bot',
                content: res.metadata?.response ?? res.metadata,
                tours: res.metadata?.tours ?? [],
                timestamp: new Date(),
            };
            setMessages((prev) => [...prev, botMessage]);

            // Increment unread count if chat is minimized
            if (!isOpen) {
                setUnreadCount((prev) => prev + 1);
            }
        } catch (error) {
            // Add error message
            const errorMessage = {
                _id: (Date.now() + 1).toString(),
                sender: 'bot',
                content: '❌ Xin lỗi, đã có lỗi xảy ra. Vui lòng thử lại sau.',
                timestamp: new Date(),
            };
            setMessages((prev) => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyPress = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const formatTime = (timestamp) => {
        const date = new Date(timestamp);
        return date.toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    return (
        <div className="fixed bottom-32 right-6 z-50">
            {isOpen ? (
                <div className="bg-white rounded-2xl shadow-2xl w-[400px] h-[650px] flex flex-col border border-gray-100 overflow-hidden">
                    {/* Header */}
                    <div className="bg-gradient-to-r from-purple-600 via-pink-600 to-blue-600 text-white p-4 relative">
                        <div className="absolute inset-0 bg-black/10"></div>
                        <div className="relative flex justify-between items-center">
                            <div className="flex items-center gap-3">
                                <Avatar
                                    size={40}
                                    icon={<RobotOutlined />}
                                    className="bg-white/20 border-2 border-white/30"
                                />
                                <div>
                                    <h3 className="font-semibold text-lg">AI hỗ trợ khách hàng</h3>
                                </div>
                            </div>
                            <Button
                                type="text"
                                icon={<CloseOutlined />}
                                onClick={() => setIsOpen(false)}
                                className="text-white hover:bg-white/20 rounded-full"
                                size="large"
                            />
                        </div>
                    </div>

                    {/* Messages */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gradient-to-b from-gray-50 to-white">
                        {messages.map((message, index) => (
                            <div
                                key={message._id || index}
                                className={`flex flex-col ${message.sender === 'user' ? 'items-end' : 'items-start'} group`}
                            >
                                <div
                                    className={`flex items-start gap-2 max-w-[85%] ${
                                        message.sender === 'user' ? 'flex-row-reverse' : ''
                                    }`}
                                >
                                    {message.sender === 'bot' && (
                                        <img
                                            src="https://promete.ai/wp-content/uploads/2023/03/avatar5-1.png"
                                            alt="avatar"
                                            className="w-10 h-10 object-cover rounded-full border-2 border-white shadow-md flex-shrink-0"
                                        />
                                    )}
                                    <div className="flex flex-col">
                                        <div
                                            className={`rounded-2xl px-4 py-3 shadow-sm ${
                                                message.sender === 'user'
                                                    ? 'bg-gradient-to-r from-blue-500 to-blue-600 text-white'
                                                    : 'bg-white border border-gray-200'
                                            }`}
                                        >
                                            <p className="whitespace-pre-wrap text-sm leading-relaxed">
                                                {message.content}
                                            </p>
                                        </div>
                                        <Text
                                            className={`text-xs mt-1 ${
                                                message.sender === 'user'
                                                    ? 'text-right text-gray-500'
                                                    : 'text-left text-gray-400'
                                            }`}
                                        >
                                            {formatTime(message.timestamp || message.createdAt)}
                                        </Text>
                                    </div>
                                </div>

                                {/* Tour cards gợi ý */}
                                {message.sender === 'bot' && message.tours?.length > 0 && (
                                    <div className="mt-2 w-full space-y-2 pl-12">
                                        {message.tours.map((tour) => {
                                            const minPrice = tour.departureSchedules?.reduce((min, s) => {
                                                return s.price?.adult > 0 && s.price.adult < min ? s.price.adult : min;
                                            }, Infinity);
                                            const price = minPrice === Infinity ? null : minPrice;

                                            return (
                                                <div
                                                    key={tour._id}
                                                    className="bg-white border border-purple-100 rounded-xl shadow-sm overflow-hidden flex gap-0"
                                                >
                                                    {tour.images?.[0] && (
                                                        <img
                                                            src={`${import.meta.env.VITE_API_URL}/uploads/products/${tour.images[0]}`}
                                                            alt={tour.title}
                                                            className="w-20 h-20 object-cover flex-shrink-0"
                                                        />
                                                    )}
                                                    <div className="flex flex-col justify-between p-2 flex-1 min-w-0">
                                                        <p className="text-xs font-semibold text-gray-800 line-clamp-2 leading-snug">
                                                            {tour.title}
                                                        </p>
                                                        <div className="flex items-center justify-between mt-1">
                                                            {price && (
                                                                <span className="text-xs text-orange-500 font-bold">
                                                                    {price.toLocaleString('vi-VN')}đ
                                                                </span>
                                                            )}
                                                            <button
                                                                onClick={() => navigate(`/detail-product/${tour._id}`)}
                                                                className="text-xs bg-gradient-to-r from-purple-500 to-pink-500 text-white px-3 py-1 rounded-full hover:from-purple-600 hover:to-pink-600 transition-all font-medium ml-auto"
                                                            >
                                                                Tham khảo ngay →
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ))}
                        {isLoading && (
                            <div className="flex justify-start">
                                <div className="flex items-start gap-2">
                                    <img
                                        src="https://promete.ai/wp-content/uploads/2023/03/avatar5-1.png"
                                        alt="avatar"
                                        className="w-10 h-10 object-cover rounded-full border-2 border-white shadow-md"
                                    />
                                    <div className="bg-white border border-gray-200 rounded-2xl px-4 py-3 shadow-sm">
                                        <div className="flex items-center gap-2">
                                            <Spin size="small" />
                                            <Text className="text-gray-500 text-sm">AI đang trả lời...</Text>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Input */}
                    <div className="p-4 bg-white border-t border-gray-100">
                        <div className="flex gap-2">
                            <Input.TextArea
                                value={inputValue}
                                onChange={(e) => setInputValue(e.target.value)}
                                onKeyPress={handleKeyPress}
                                placeholder="💬 Nhập tin nhắn của bạn..."
                                autoSize={{ minRows: 1, maxRows: 4 }}
                                className="flex-1 rounded-xl border-gray-200 focus:border-purple-500 focus:shadow-md transition-all"
                                disabled={isLoading}
                                autoFocus
                            />
                            <Button
                                type="primary"
                                icon={<SendOutlined />}
                                onClick={handleSend}
                                disabled={isLoading || !inputValue.trim()}
                                className="bg-gradient-to-r from-purple-500 to-pink-500 border-0 rounded-xl shadow-md hover:shadow-lg transition-all"
                                size="large"
                            />
                        </div>
                        <div className="flex items-center justify-between mt-2">
                            <Text className="text-xs text-gray-400">
                                💡 Nhấn Enter để gửi, Shift + Enter để xuống dòng
                            </Text>
                            {!dataUser._id && (
                                <Text className="text-xs text-orange-500">
                                    🔐 Đăng nhập để sử dụng đầy đủ tính năng
                                </Text>
                            )}
                        </div>
                    </div>
                </div>
            ) : (
                <Tooltip title="Chat với AI Assistant" placement="left">
                    <div className="relative">
                        <button
                            onClick={() => setIsOpen(true)}
                            className="w-16 h-16 rounded-full bg-gradient-to-r from-purple-500 via-pink-500 to-blue-500 hover:from-purple-600 hover:via-pink-600 hover:to-blue-600 flex items-center justify-center shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-110"
                        >
                            <MessageOutlined className="text-white text-2xl" />
                        </button>
                        {unreadCount > 0 && (
                            <Badge
                                count={unreadCount}
                                className="absolute -top-2 -right-2"
                                style={{ backgroundColor: '#ff4d4f' }}
                            />
                        )}
                        <div className="absolute -top-1 -right-1 w-4 h-4 bg-green-400 rounded-full animate-pulse border-2 border-white"></div>
                    </div>
                </Tooltip>
            )}
        </div>
    );
}

export default Chatbot;
