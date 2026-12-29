import { randomBytes } from "node:crypto";
import { MessageType, MessageState, MessageItemType, type CDNMedia, type MessageItem, type WeixinMessage } from "../ilink/types.js";
import type { UploadedInfo } from "../ilink/media.js";

export function generateClientId(): string {
  return `pi-weixin-bridge:${Date.now()}-${randomBytes(4).toString("hex")}`;
}

interface BaseReplyOptions {
  to: string;
  contextToken?: string;
  clientId?: string;
}

function replyEnvelope(item: MessageItem, options: BaseReplyOptions): WeixinMessage {
  return {
    from_user_id: "",
    to_user_id: options.to,
    client_id: options.clientId ?? generateClientId(),
    message_type: MessageType.BOT,
    message_state: MessageState.FINISH,
    item_list: [item],
    context_token: options.contextToken,
  };
}

function mediaItem(uploaded: UploadedInfo): CDNMedia {
  return {
    encrypt_query_param: uploaded.downloadEncryptedQueryParam,
    // aes_key 字段为 base64(hex 字符串的 ASCII)，与入站 parseAesKey 的 hex 分支对应
    aes_key: Buffer.from(uploaded.aeskeyHex).toString("base64"),
    encrypt_type: 1,
  };
}

/** 构造文本回复消息 */
export function buildTextMessage(text: string, options: BaseReplyOptions): WeixinMessage {
  return replyEnvelope({ type: MessageItemType.TEXT, text_item: { text } }, options);
}

/** 构造图片消息（需先经 uploadImage 上传得到 UploadedInfo） */
export function buildImageMessage(uploaded: UploadedInfo, options: BaseReplyOptions): WeixinMessage {
  const imageItem: MessageItem = {
    type: MessageItemType.IMAGE,
    image_item: {
      media: mediaItem(uploaded),
      mid_size: uploaded.fileSizeCiphertext,
    },
  };
  return replyEnvelope(imageItem, options);
}

/** 构造文件消息（需先经 uploadFile 上传） */
export function buildFileMessage(uploaded: UploadedInfo, fileName: string, options: BaseReplyOptions): WeixinMessage {
  const fileItem: MessageItem = {
    type: MessageItemType.FILE,
    file_item: {
      media: mediaItem(uploaded),
      file_name: fileName,
      len: String(uploaded.fileSize),
    },
  };
  return replyEnvelope(fileItem, options);
}
