<template>
  <div class="grooming-panel">
    <div class="between mb8">
      <div class="bold sm">洗护记录</div>
      <span v-if="record" class="small muted num">{{ shortTime(record.updated_at) }} 更新</span>
    </div>
    <div class="form-grid">
      <div class="field">
        <label>毛况 / 皮肤</label>
        <input v-model.trim="form.coat_skin" class="input input-sm" maxlength="500" :disabled="!editable" placeholder="如：毛发打结、皮肤无红肿" />
      </div>
      <div class="field">
        <label>造型 / 剪毛</label>
        <input v-model.trim="form.style" class="input input-sm" maxlength="500" :disabled="!editable" placeholder="如：泰迪装、短毛修剪" />
      </div>
      <div class="field span-all">
        <label>下次建议 / 客户反馈</label>
        <input v-model.trim="form.advice_feedback" class="input input-sm" maxlength="500" :disabled="!editable" placeholder="如：建议两周后复查；客户反馈很满意" />
      </div>
      <div class="field span-all">
        <label>备注</label>
        <input v-model.trim="form.notes" class="input input-sm" maxlength="1000" :disabled="!editable" placeholder="其他需要记录的情况" />
      </div>
    </div>

    <template v-if="record">
      <div v-if="record.photo_ids && record.photo_ids.length" class="photo-grid mt8">
        <div v-for="pid in record.photo_ids" :key="pid" class="ph-wrap">
          <a :href="`/api/grooming-photos/${pid}`" target="_blank" rel="noopener">
            <img class="ph" :src="`/api/grooming-photos/${pid}`" alt="洗护照片" loading="lazy" />
          </a>
          <button v-if="editable" class="ph-del" type="button" aria-label="删除照片" @click="emit('remove-photo', pid)">×</button>
        </div>
      </div>
      <div v-if="record.videos && record.videos.length" class="video-grid mt8">
        <div v-for="v in record.videos" :key="v.id" class="video-item">
          <video class="care-video" controls preload="metadata" playsinline :src="`/api/grooming-videos/${v.id}`"></video>
          <button v-if="editable" class="btn btn-danger-ghost btn-xs mt4" type="button" @click="emit('remove-video', v.id)">删除视频</button>
        </div>
      </div>
      <div v-if="!editable && !(record.photo_ids && record.photo_ids.length) && !(record.videos && record.videos.length) && !record.coat_skin && !record.style && !record.advice_feedback && !record.notes" class="hint mt4">暂无洗护内容</div>
    </template>

    <template v-if="editable">
      <div class="between mt10">
        <label class="check">
          <input type="checkbox" v-model="form.visible_to_customer" />
          <span>对客户可见（同步到客户 App 并发送消息提醒）</span>
        </label>
      </div>
      <MediaPicker v-model:photos="photos" v-model:videos="videos" class="mt8" />
      <div class="row mt10" style="justify-content: flex-end">
        <button class="btn btn-primary btn-sm" type="button" :disabled="saving" @click="submit">
          {{ saving ? '保存中…' : record ? '保存修改' : '保存洗护记录' }}
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { shortTime } from '../utils/format';
import MediaPicker from './MediaPicker.vue';

const props = withDefaults(defineProps<{ record?: any | null; editable?: boolean; saving?: boolean }>(), {
  record: null,
  editable: false,
  saving: false,
});
const emit = defineEmits<{
  (e: 'save', payload: { meta: Record<string, any>; photos: File[]; videos: File[] }): void;
  (e: 'remove-photo', id: number): void;
  (e: 'remove-video', id: number): void;
}>();

const form = reactive({ coat_skin: '', style: '', advice_feedback: '', notes: '', visible_to_customer: true });
const photos = ref<File[]>([]);
const videos = ref<File[]>([]);

function syncFromRecord() {
  const r = props.record;
  form.coat_skin = r?.coat_skin || '';
  form.style = r?.style || '';
  form.advice_feedback = r?.advice_feedback || '';
  form.notes = r?.notes || '';
  form.visible_to_customer = r ? Boolean(r.visible_to_customer) : true;
  photos.value = [];
  videos.value = [];
}

watch(() => [props.record?.id, props.record?.updated_at, props.editable], syncFromRecord, { immediate: true });

function submit() {
  emit('save', {
    meta: {
      coat_skin: form.coat_skin,
      style: form.style,
      advice_feedback: form.advice_feedback,
      notes: form.notes,
      visible_to_customer: form.visible_to_customer,
    },
    photos: photos.value,
    videos: videos.value,
  });
}
</script>
