<template>
  <div class="media-picker">
    <div class="row gap8">
      <label class="btn btn-sm" style="cursor: pointer">
        <Icon name="upload" :size="14" /> 添加照片（最多 {{ photoMax }} 张）
        <input type="file" accept="image/*" multiple style="display: none" @change="onPhotoPick" />
      </label>
      <label class="btn btn-sm" style="cursor: pointer">
        <Icon name="upload" :size="14" /> 添加视频（数量不限）
        <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" multiple style="display: none" @change="onVideoPick" />
      </label>
      <span class="small muted">已选照片 {{ photos.length }}/{{ photoMax }} · 视频 {{ videos.length }} 个</span>
    </div>
    <div class="hint mt4">视频建议在员工 App 上传，可自动压缩；电脑网页按原文件上传。单条记录本次上传的全部照片和视频合计不超过 200MB（当前 {{ fileSizeLabel(totalBytes) }}）。</div>

    <div v-if="photos.length" class="photo-grid mt8">
      <div v-for="(f, i) in photos" :key="`${f.name}-${f.size}-${i}`" class="ph-wrap">
        <img v-if="previews.get(f)" class="ph" :src="previews.get(f)" alt="待上传照片" />
        <div v-else class="ph" style="display: grid; place-items: center; font-size: 11px; color: var(--muted)">图片</div>
        <button class="ph-del" type="button" aria-label="移除照片" @click="removePhoto(i)">×</button>
      </div>
    </div>
    <div v-if="videos.length" class="video-list mt8">
      <div v-for="(f, i) in videos" :key="`${f.name}-${f.size}-${i}`" class="video-file-item">
        <span class="vf-name">🎬 {{ f.name }}</span>
        <span class="small muted num">{{ fileSizeLabel(f.size) }}</span>
        <button class="btn btn-danger-ghost btn-xs" type="button" @click="removeVideo(i)">移除</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { toast } from '../store';
import Icon from './Icon.vue';
import { CARE_MEDIA_MAX_BYTES, fileSizeLabel, totalMediaBytes } from '../utils/careUpload';

const props = withDefaults(defineProps<{ photoMax?: number }>(), { photoMax: 6 });
const photos = defineModel<File[]>('photos', { default: () => [] });
const videos = defineModel<File[]>('videos', { default: () => [] });

const previews = reactive(new Map<File, string>());
const totalBytes = computed(() => totalMediaBytes(photos.value, videos.value));

// 清空外部列表时同步移除预览
watch(
  () => [photos.value, videos.value],
  () => {
    for (const key of [...previews.keys()]) {
      if (!photos.value.includes(key)) previews.delete(key);
    }
  }
);

function checkTotal(addBytes: number): boolean {
  if (totalBytes.value + addBytes > CARE_MEDIA_MAX_BYTES) {
    toast('单条记录本次上传的照片和视频总大小不能超过 200MB', 'error');
    return false;
  }
  return true;
}

function onPhotoPick(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = '';
  for (const f of files) {
    if (photos.value.length >= props.photoMax) {
      toast(`每条记录最多上传 ${props.photoMax} 张照片`, 'error');
      break;
    }
    if (!f.type.startsWith('image/')) continue;
    if (!checkTotal(f.size)) break;
    photos.value = [...photos.value, f];
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') previews.set(f, reader.result);
    };
    reader.readAsDataURL(f);
  }
}

function onVideoPick(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = '';
  for (const f of files) {
    const name = f.name.toLowerCase();
    const okType =
      f.type === 'video/mp4' ||
      f.type === 'video/quicktime' ||
      f.type === 'video/webm' ||
      /\.(mp4|mov|m4v|webm)$/.test(name);
    if (!okType) {
      toast(`视频「${f.name}」格式不支持，请上传 MP4 / MOV / WebM`, 'error');
      continue;
    }
    if (!checkTotal(f.size)) break;
    videos.value = [...videos.value, f];
  }
}

function removePhoto(i: number) {
  const next = [...photos.value];
  next.splice(i, 1);
  photos.value = next;
}
function removeVideo(i: number) {
  const next = [...videos.value];
  next.splice(i, 1);
  videos.value = next;
}
</script>
