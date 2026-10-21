# EVALUATION

연구 질문(PRD §11): 관계 분석(C)이 키워드(A)·직접 관련만(B)보다 관심 대상의 관련 기사를 더 잘 찾는가?

## 현재 상태: 실험 전

`fixtures/evaluation.jsonl`은 **합성 20건**이며, 라벨과 예측이 모두 같은 작성자가 만든 demo fixture에서 나온다. 따라서 아래 수치는 **순환적**이고 평가기 동작 확인일 뿐이다. 성능 주장에 쓰지 않는다.

```
npm run evaluate -- --dataset fixtures/evaluation.jsonl   (2026-10-14)
A_keyword            P=1.00 R=0.50 F1=0.67
B_ai_direct          P=1.00 R=0.57 F1=0.73
C_ai_direct_indirect P=1.00 R=1.00 F1=1.00   ← fixture가 정답을 그대로 담고 있어 당연한 결과
```

## 실제 실험 절차 (T11)

1. live 파이프라인으로 실제 기사 100~150개, 기사×관심 대상 200쌍 이상 확보. 확보량이 부족하면 그대로 보고.
2. 같은 기준으로 사람이 라벨(direct/indirect/none/insufficient), 일부는 2인 교차 검토.
3. 같은 사건·번역 중복은 같은 split에 (`event_group`). dev로만 프롬프트 조정, test는 마지막 1회.
4. 관계 자료는 기사 시점 이전에 유효한 것만.
5. `scripts/evaluate.ts`에 `--predictions db`(article_matches 조회) 구현 후 실행. 모델·프롬프트·관계 버전·실행 시각을 결과에 포함.
6. 지표: Precision/Recall/F1, 무관 알림 비율, 언어별·직접/간접별. 알림이 적다는 것만으로 좋다고 주장하지 않는다.
7. 발견 시간: 발행→수집(first_seen_at)→분석(analysis_runs.created_at)→알림(notifications.created_at). GDELT는 발행 시각이 없어 수집 이후 구간만 측정 가능.
